import { Router } from "express";
import { supabase } from "../utils/supabase.js";
import { canTouchBarangay, check, fullName, httpError, numericId, scopeToBarangay, toDay, VERIFIED } from "../utils/helpers.js";
import { invalidateAccount, requireActiveAccount, requireAuth, requireSection, requireStaff } from "../middleware/auth.js";
import { notifyAccount } from "../utils/notify.js";
import {
  deleteVerificationImages, inspectPrivateImage, MAX_VERIFICATION_BYTES, VERIFICATION_FORMATS,
  VERIFICATION_SLOTS, verificationFolder,
} from "../utils/cloudinary.js";
import {
  addDays, ID_TYPES, KEEP_DAYS, LOCK_DAYS, MAX_REJECTIONS, missingProfileFields, NO_BACK_TYPES,
  pendingRequestOf, profileSnapshot,
} from "../utils/verification.js";

// Online resident verification.
//   Resident: GET /me (where am I?), POST /submit (send ID and selfie)
//   Staff with the Residents section (own barangay only): GET / (list), GET /:id (one), POST /:id/approve, POST /:id/reject
// Photos are not served here: staff open them through GET /api/uploads/verification/:id/:slot
const router = Router();
const reviewer = [requireAuth, requireStaff, requireSection("residents")];
const REVIEWED = ["Approved", "Rejected", "Needs Resubmission"];
const ALLOWED_FORMATS = VERIFICATION_FORMATS.split(",");

const isLocked = (account) =>
  Boolean(account.verification_locked_until) && new Date(account.verification_locked_until) > new Date();

// Where this resident stands. One of: verified, pending_review, locked, can_submit
async function stateFor(account) {
  const latest = check(
    await supabase
      .from("verification_requests")
      .select("verification_id, status, submitted_at, id_type, rejection_reason, reviewed_at")
      .eq("account_id", account.account_id)
      .order("submitted_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  );
  const missing = missingProfileFields(account);
  let state = "can_submit";
  if (account.verification_status === VERIFIED) state = "verified";
  else if (latest?.status === "Pending Review") state = "pending_review";
  else if (isLocked(account)) state = "locked";

  const failed = latest && ["Rejected", "Needs Resubmission"].includes(latest.status);
  return {
    state,
    profile_complete: missing.length === 0,
    missing,
    attempts_left: Math.max(0, MAX_REJECTIONS - (account.verification_rejections ?? 0)),
    max_attempts: MAX_REJECTIONS,
    locked_until: state === "locked" ? account.verification_locked_until : null,
    pending: state === "pending_review" ? { id: latest.verification_id, date: toDay(latest.submitted_at), id_type: latest.id_type } : null,
    last_rejection: failed
      ? {
          date: toDay(latest.reviewed_at ?? latest.submitted_at),
          reason: latest.rejection_reason || "Your photos were removed. Please send them again.",
        }
      : null,
    id_types: ID_TYPES,
  };
}

async function freshAccount(id) {
  return check(await supabase.from("accounts").select("*").eq("account_id", id).single());
}

router.get("/me", requireAuth, async (req, res) => {
  if (req.isStaff) throw httpError(403, "Only residents verify their account.");
  res.json(await stateFor(await freshAccount(req.account.account_id)));
});

// Resident: send the ID and selfie. Photos are uploaded first (POST /api/uploads/verification/sign), then their
// public_ids are sent here. Body: { id_type, other_id_name, proof_name, consent: true, images: { front, back, selfie, proof } }
// where every image is { public_id }.
router.post("/submit", requireAuth, requireActiveAccount, async (req, res) => {
  if (req.isStaff) throw httpError(403, "Only residents verify their account.");
  if (req.isVerified) throw httpError(400, "Your account is already verified.");
  const account = await freshAccount(req.account.account_id);
  if (account.verification_status === VERIFIED) throw httpError(400, "Your account is already verified.");
  if (!account.brgy_id) throw httpError(400, "Your account has no barangay yet.");
  if (isLocked(account)) throw httpError(403, "You can't send a new verification yet. Please wait for the waiting period to end.");
  if (await pendingRequestOf(account.account_id)) throw httpError(400, "Your verification is already waiting for review.");

  const missing = missingProfileFields(account);
  if (missing.length) throw httpError(400, `Please complete your details first: ${missing.join(", ")}.`);

  const { id_type, other_id_name, proof_name, consent, images } = req.body ?? {};
  if (consent !== true) throw httpError(400, "Please tick the box to agree before sending.");
  if (!ID_TYPES.includes(id_type)) throw httpError(400, "Please choose the kind of ID.");
  const otherName = String(other_id_name ?? "").trim().slice(0, 100);
  if (id_type === "Others" && !otherName) throw httpError(400, "Please write the name of your document.");
  if (!images || typeof images !== "object") throw httpError(400, "Please upload your photos.");

  const needed = ["front", "selfie", ...(NO_BACK_TYPES.includes(id_type) ? [] : ["back"])];
  const sent = VERIFICATION_SLOTS.filter((slot) => images[slot]?.public_id);
  for (const slot of needed) if (!sent.includes(slot)) throw httpError(400, `Please upload your ${slot === "selfie" ? "selfie" : `ID ${slot}`} photo.`);

  const folder = verificationFolder(account.brgy_id, account.account_id);
  const ids = sent.map((slot) => String(images[slot].public_id));
  if (new Set(ids).size !== ids.length) throw httpError(400, "Each photo must be different.");
  sent.forEach((slot, i) => {
    if (!ids[i].startsWith(`${folder}/${slot}-`)) throw httpError(400, "One of the photos isn't valid. Please upload it again.");
  });

  let stored;
  try {
    stored = await Promise.all(ids.map((id) => inspectPrivateImage(id)));
  } catch {
    throw httpError(400, "One of your photos didn't finish uploading. Please upload it again.");
  }
  const bad = stored.find((s) => s.bytes > MAX_VERIFICATION_BYTES || !ALLOWED_FORMATS.includes(s.format));
  if (bad) {
    await deleteVerificationImages(Object.fromEntries(sent.map((slot, i) => [slot, { public_id: ids[i] }]))).catch(() => {});
    throw httpError(400, "Photos must be JPG, PNG or WEBP and up to 5 MB each. Please upload them again.");
  }

  const saved = Object.fromEntries(sent.map((slot, i) => [slot, { public_id: ids[i], format: stored[i].format, bytes: stored[i].bytes }]));
  const { error } = await supabase.from("verification_requests").insert({
    account_id: account.account_id,
    brgy_id: account.brgy_id,
    id_type,
    other_id_name: id_type === "Others" ? otherName : null,
    proof_name: images.proof?.public_id ? String(proof_name ?? "").trim().slice(0, 100) || null : null,
    images: saved,
    profile_snapshot: profileSnapshot(account),
    consent_at: new Date().toISOString(),
  });
  if (error) {
    if (error.code === "23505") throw httpError(400, "Your verification is already waiting for review.");
    throw httpError(500, error.message);
  }
  invalidateAccount(account.account_id);
  res.status(201).json(await stateFor(account));
});

// ---- Staff ----
const PERSON =
  "first_name, middle_name, last_name, email, contact_number, address, birthdate, sex, civil_status";
const SELECT = `*, resident:accounts!verification_requests_account_id_fkey(${PERSON})`;

const toItem = (r) => {
  const p = r.resident ?? {};
  return {
    id: r.verification_id,
    status: r.status,
    id_type: r.id_type,
    other_id_name: r.other_id_name ?? "",
    proof_name: r.proof_name ?? "",
    submitted: toDay(r.submitted_at),
    reviewed: toDay(r.reviewed_at),
    rejection_reason: r.rejection_reason ?? "",
    brgy_id: r.brgy_id,
    photos_deleted: Boolean(r.images_deleted_at) || !r.images,
    resident: {
      id: r.account_id,
      name: fullName(p),
      email: p.email ?? "",
      contact: p.contact_number ?? "",
      address: p.address ?? "",
      birthdate: p.birthdate ?? "",
      sex: p.sex ?? "",
      civil_status: p.civil_status ?? "",
    },
  };
};

async function requestFor(req) {
  const row = check(
    await supabase.from("verification_requests").select(SELECT).eq("verification_id", numericId(req.params.id, "Request")).maybeSingle(),
  );
  if (!row || !canTouchBarangay(req.account, row.brgy_id)) throw httpError(404, "Verification request not found.");
  return row;
}

const cleanReason = (value) => {
  const reason = typeof value === "string" ? value.trim() : "";
  if (reason.length < 5) throw httpError(400, "Please write a reason (at least 5 characters).");
  return reason.slice(0, 300);
};

// Staff: the list. ?status=reviewed shows the finished ones, anything else shows the ones waiting.
router.get("/", ...reviewer, async (req, res) => {
  const reviewed = req.query.status === "reviewed";
  let query = supabase.from("verification_requests").select(SELECT).limit(100);
  query = reviewed
    ? query.in("status", REVIEWED).order("reviewed_at", { ascending: false })
    : query.eq("status", "Pending Review").order("submitted_at", { ascending: true }); // oldest first
  res.json(check(await scopeToBarangay(query, req.account)).map(toItem));
});

// Staff: one request, with the details the resident saved at the time of sending
router.get("/:id", ...reviewer, async (req, res) => {
  const row = await requestFor(req);
  const photos = Object.fromEntries(
    VERIFICATION_SLOTS.map((slot) => [slot, Boolean(row.images?.[slot]) && !row.images_deleted_at]),
  );
  res.json({ ...toItem(row), photos, details_sent: row.profile_snapshot, consent: toDay(row.consent_at) });
});

router.post("/:id/approve", ...reviewer, async (req, res) => {
  const row = await requestFor(req);
  if (row.status !== "Pending Review") throw httpError(400, "This request was already reviewed.");
  const now = new Date().toISOString();

  const won = check(
    await supabase
      .from("verification_requests")
      .update({ status: "Approved", reviewed_at: now, reviewed_by: req.account.account_id, delete_after: addDays(KEEP_DAYS) })
      .eq("verification_id", row.verification_id)
      .eq("status", "Pending Review")
      .select("verification_id"),
  );
  if (!won.length) throw httpError(409, "Someone else already reviewed this request.");

  check(
    await supabase
      .from("accounts")
      .update({ verification_status: VERIFIED, verified_at: now, verification_rejections: 0, verification_locked_until: null })
      .eq("account_id", row.account_id)
      .select("account_id"),
  );
  invalidateAccount(row.account_id);
  await notifyAccount(row.account_id, "Your resident account has been verified. You can now request documents and send concern reports.");
  res.json({ ...toItem({ ...row, status: "Approved", reviewed_at: now }) });
});

router.post("/:id/reject", ...reviewer, async (req, res) => {
  const row = await requestFor(req);
  const reason = cleanReason(req.body?.reason);
  if (row.status !== "Pending Review") throw httpError(400, "This request was already reviewed.");
  const now = new Date().toISOString();

  const won = check(
    await supabase
      .from("verification_requests")
      .update({ status: "Rejected", rejection_reason: reason, reviewed_at: now, reviewed_by: req.account.account_id, delete_after: addDays(KEEP_DAYS) })
      .eq("verification_id", row.verification_id)
      .eq("status", "Pending Review")
      .select("verification_id"),
  );
  if (!won.length) throw httpError(409, "Someone else already reviewed this request.");

  const account = check(await supabase.from("accounts").select("verification_rejections").eq("account_id", row.account_id).single());
  const count = (account.verification_rejections ?? 0) + 1;
  const lock = count >= MAX_REJECTIONS;
  check(
    await supabase
      .from("accounts")
      .update(lock ? { verification_rejections: 0, verification_locked_until: addDays(LOCK_DAYS) } : { verification_rejections: count })
      .eq("account_id", row.account_id)
      .select("account_id"),
  );
  invalidateAccount(row.account_id);

  await notifyAccount(
    row.account_id,
    lock
      ? `Your verification was rejected: ${reason} You have used all ${MAX_REJECTIONS} tries. You can send it again after ${LOCK_DAYS} days, or visit the barangay hall to be verified.`
      : `Your verification was rejected: ${reason} You have ${MAX_REJECTIONS - count} of ${MAX_REJECTIONS} tries left. Please fix it and send it again.`,
  );
  res.json({ ...toItem({ ...row, status: "Rejected", reviewed_at: now, rejection_reason: reason }), locked: lock });
});

export default router;
