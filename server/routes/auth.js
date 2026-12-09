import { Router } from "express";
import { supabase, createAuthClient } from "../utils/supabase.js";
import { check, httpError, MIN_PASSWORD, PENDING, VERIFIED } from "../utils/helpers.js";
import { ACCOUNT_SELECT, ADMIN_WEIGHT, STAFF_WEIGHT, SUPER_WEIGHT, invalidateAccount, requireAuth, sectionsOf } from "../middleware/auth.js";
import { standingFields, standingOf } from "./moderation.js";
import {
  changesLockedField, CIVIL_STATUS, cleanPhone, isPhone, parseBirthdate, pendingRequestOf, SEX,
} from "../utils/verification.js";

const router = Router();
const RESIDENT_ROLE_ID = 1;

export const toMe = (a) => ({
  id: a.account_id,
  first_name: a.first_name,
  middle_name: a.middle_name ?? "",
  last_name: a.last_name,
  email: a.email,
  address: a.address ?? "",
  contact_number: a.contact_number ?? "",
  birthdate: a.birthdate ?? "",
  sex: a.sex ?? "",
  civil_status: a.civil_status ?? "",
  verified: a.verification_status === VERIFIED,
  brgy_id: a.brgy_id,
  barangay: a.barangays ?? null,
  role: a.roles?.role_name ?? "",
  is_staff: (a.roles?.weight ?? 0) >= STAFF_WEIGHT,
  is_super: (a.roles?.weight ?? 0) >= SUPER_WEIGHT,
  is_owner: (a.roles?.weight ?? 0) >= ADMIN_WEIGHT,
  must_change_password: Boolean(a.must_change_password),
  sections: sectionsOf(a), // the staff-panel sections this account may open (the app hides the rest)
});

// toMe + the account's moderation standing (deactivation, active warnings, latest appeal)
export const toMeWithStanding = async (a) => {
  const me = toMe(a);
  if (me.is_staff) return { ...me, ...standingFields({}, null) };
  const standing = (await standingOf([a]))[a.account_id];
  return { ...me, ...standingFields(a, standing) };
};

const tokens = (session) => ({
  access_token: session.access_token,
  refresh_token: session.refresh_token,
});

async function signIn(email, password) {
  const { data, error } = await createAuthClient().auth.signInWithPassword({ email, password });
  if (error) console.log("LOGIN FAIL:", error.status, error.code, error.message);
  if (error || !data.session) throw httpError(401, "Incorrect email or password.");
  return tokens(data.session);
}

router.post("/signup", async (req, res) => {
  const { first_name, last_name, email, password, brgy_id } = req.body ?? {};
  if (!first_name?.trim() || !last_name?.trim() || !email?.trim() || !password) {
    throw httpError(400, "Please fill in every field.");
  }
  if (password.length < MIN_PASSWORD) {
    throw httpError(400, `Use a password with at least ${MIN_PASSWORD} characters.`);
  }

  // Location IDs are 10-digit codes that start with 0, so keep them as strings (never Number()).
  const brgyId = String(brgy_id ?? "").trim();
  if (!/^\d{10}$/.test(brgyId)) throw httpError(400, "Please choose your barangay.");

  const barangay = check(
    await supabase.from("barangays").select("brgy_id").eq("brgy_id", brgyId).maybeSingle(),
  );
  if (!barangay) throw httpError(400, "That barangay doesn't exist.");

  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.admin.createUser({
    email: cleanEmail,
    password,
    email_confirm: true,
  });
  if (error) {
    const exists = error.code === "email_exists" || /already/i.test(error.message);
    throw httpError(400, exists ? "An account with this email already exists. Log in instead." : error.message);
  }

  // upsert, not insert: a database trigger on auth.users may already have created this row
  const { error: profileError } = await supabase.from("accounts").upsert(
    {
      account_id: data.user.id,
      first_name: first_name.trim(),
      last_name: last_name.trim(),
      email: cleanEmail,
      address: "",
      contact_number: "",
      verification_status: PENDING,
      brgy_id: brgyId,
      role_id: RESIDENT_ROLE_ID,
    },
    { onConflict: "account_id" },
  );
  if (profileError) {
    await supabase.auth.admin.deleteUser(data.user.id);
    throw httpError(400, `Couldn't create your profile: ${profileError.message}`);
  }

  res.status(201).json(await signIn(cleanEmail, password));
});

router.post("/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email || !password) throw httpError(400, "Enter your email and password.");
  res.json(await signIn(email.trim().toLowerCase(), password));
});

router.post("/refresh", async (req, res) => {
  const { refresh_token } = req.body ?? {};
  if (!refresh_token) throw httpError(400, "Missing refresh token.");
  const { data, error } = await createAuthClient().auth.refreshSession({ refresh_token });
  if (error || !data.session) throw httpError(401, "Your session has expired. Please log in again.");
  res.json(tokens(data.session));
});

router.get("/me", requireAuth, async (req, res) => {
  res.json(await toMeWithStanding(req.account));
});

// Birthdate, sex and civil status, only the ones the form sent (an older form that doesn't send them keeps what is saved)
function newDetails(body) {
  const out = {};
  if (body.birthdate !== undefined) out.birthdate = body.birthdate ? parseBirthdate(body.birthdate) : null;
  if (body.sex !== undefined) {
    if (body.sex && !SEX.includes(body.sex)) throw httpError(400, "Please choose Male or Female.");
    out.sex = body.sex || null;
  }
  if (body.civil_status !== undefined) {
    if (body.civil_status && !CIVIL_STATUS.includes(body.civil_status)) throw httpError(400, "Please choose a valid civil status.");
    out.civil_status = body.civil_status || null;
  }
  return out;
}

// A resident's details are locked while the account is verified or its verification waits for review.
// Only the contact number can change then. (Verified residents change the rest through an account update request.)
router.patch("/me", requireAuth, async (req, res) => {
  const body = req.body ?? {};
  const { first_name, middle_name, last_name, address, contact_number } = body;

  const contact = contact_number === undefined ? undefined : cleanPhone(contact_number);
  if (contact && !isPhone(contact)) throw httpError(400, "Please enter a valid mobile number, like 09171234567.");

  const locked = !req.isStaff && (req.isVerified || Boolean(await pendingRequestOf(req.account.account_id)));
  let changes;
  if (locked) {
    if (changesLockedField(body, req.account)) {
      throw httpError(
        403,
        req.isVerified
          ? "Your details are locked because your account is verified. Send an account update request to change them."
          : "Your details can't be changed while your verification is waiting for review.",
      );
    }
    changes = contact === undefined ? {} : { contact_number: contact };
    // A verified resident may fill in a detail that is still empty (accounts from before the new details),
    // but never change one that is already filled.
    if (req.isVerified) {
      const fill = { ...(body.address?.trim() ? { address: body.address.trim() } : {}), ...newDetails(body) };
      for (const [key, value] of Object.entries(fill)) {
        if (value && !String(req.account[key] ?? "").trim()) changes[key] = value;
      }
    }
  } else {
    if (!first_name?.trim() || !last_name?.trim()) {
      throw httpError(400, "First and last name are required.");
    }
    changes = {
      first_name: first_name.trim(),
      middle_name: middle_name?.trim() || null,
      last_name: last_name.trim(),
      address: address?.trim() ?? "",
      contact_number: contact ?? "",
    };
    Object.assign(changes, newDetails(body));
  }

  const updated = Object.keys(changes).length
    ? check(await supabase.from("accounts").update(changes).eq("account_id", req.account.account_id).select(ACCOUNT_SELECT).single())
    : req.account;
  invalidateAccount(req.account.account_id);
  res.json(await toMeWithStanding(updated));
});

// Change Password: needs the current (temporary) password first, then the new one.
//                  This is also what clears "must_change_password" after a reset by the Super Admin.
router.post("/change-password", requireAuth, async (req, res) => {
  const { current_password, new_password } = req.body ?? {};
  if (!current_password || !new_password) throw httpError(400, "Please fill in every field.");
  if (new_password.length < MIN_PASSWORD) {
    throw httpError(400, `Use a password with at least ${MIN_PASSWORD} characters.`);
  }
  if (new_password === current_password) {
    throw httpError(400, "Your new password must be different from the temporary password.");
  }

  // Check the current password the same way a log in does. 400, not 401: a wrong password is not an expired session.
  const attempt = await createAuthClient().auth.signInWithPassword({
    email: req.account.email,
    password: current_password,
  });
  if (attempt.error || !attempt.data.session) throw httpError(400, "The temporary password is incorrect.");

  const { error } = await supabase.auth.admin.updateUserById(req.account.account_id, { password: new_password });
  if (error) throw httpError(400, `Couldn't change the password: ${error.message}`);

  check(
    await supabase
      .from("accounts")
      .update({ must_change_password: false })
      .eq("account_id", req.account.account_id)
      .select("account_id"),
  );
  invalidateAccount(req.account.account_id);
  res.json(await signIn(req.account.email, new_password)); // fresh tokens for the new password
});

export default router;