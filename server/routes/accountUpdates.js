import { Router } from "express";
import { supabase } from "../utils/supabase.js";
import { canTouchBarangay, check, fullName, httpError, numericId, scopeToBarangay, toDay, VERIFIED } from "../utils/helpers.js";
import { invalidateAccount, requireActiveAccount, requireAuth, requireSection, requireStaff } from "../middleware/auth.js";
import { notifyAccount } from "../utils/notify.js";
import { CIVIL_STATUS, parseBirthdate, SEX } from "../utils/verification.js";

// Account update requests: a verified resident asks to change the details that are locked.
//   Resident: GET /me, POST / (send a request), DELETE /mine (cancel the waiting one)
//   Staff with the Residents section (own barangay only): GET /, POST /:id/approve, POST /:id/reject
const router = Router();
const reviewer = [requireAuth, requireStaff, requireSection("residents")];
const REVIEWED = ["Approved", "Rejected"];

const FIELDS = ["first_name", "middle_name", "last_name", "address", "birthdate", "sex", "civil_status"];
const NEEDED = ["first_name", "last_name", "address", "birthdate", "sex", "civil_status"]; // can't be made empty
const WORDS = { first_name: "first name", last_name: "last name", address: "home address", birthdate: "birthdate", sex: "sex", civil_status: "civil status" };
const COLUMNS = `account_id, brgy_id, verification_status, ${FIELDS.join(", ")}`;
const text = (v) => String(v ?? "").trim();

const pick = (a) => Object.fromEntries(FIELDS.map((k) => [k, a[k] ?? ""]));

const toItem = (r) => ({
  id: r.update_id,
  status: r.status,
  old_values: r.old_values,
  new_values: r.new_values,
  reason: r.reason,
  submitted: toDay(r.submitted_at),
  reviewed: toDay(r.reviewed_at),
  rejection_reason: r.rejection_reason ?? "",
  brgy_id: r.brgy_id,
  resident: { id: r.account_id, name: r.resident ? fullName(r.resident) : "", email: r.resident?.email ?? "" },
});
const SELECT = "*, resident:accounts!account_update_requests_account_id_fkey(first_name, middle_name, last_name, email)";

// ---- Resident ----
router.get("/me", requireAuth, async (req, res) => {
  const rows = check(
    await supabase
      .from("account_update_requests")
      .select("*")
      .eq("account_id", req.account.account_id)
      .order("submitted_at", { ascending: false })
      .limit(1),
  );
  const latest = rows[0] ? toItem(rows[0]) : null;
  res.json({
    can_request: Boolean(req.isVerified) && !req.isStaff && latest?.status !== "Pending Review",
    pending: latest?.status === "Pending Review" ? latest : null,
    last: latest && latest.status !== "Pending Review" ? latest : null,
  });
});

router.post("/", requireAuth, requireActiveAccount, async (req, res) => {
  if (req.isStaff) throw httpError(403, "Only residents send account update requests.");
  const account = check(await supabase.from("accounts").select(COLUMNS).eq("account_id", req.account.account_id).single());
  if (account.verification_status !== VERIFIED) {
    throw httpError(400, "You can change your details yourself while your account is not verified yet.");
  }
  const body = req.body ?? {};
  const reason = text(body.reason);
  if (reason.length < 5) throw httpError(400, "Please tell us why you want to change your details (at least 5 characters).");

  const changes = {};
  for (const key of FIELDS) {
    if (body[key] === undefined) continue;
    let value = text(body[key]);
    if (NEEDED.includes(key) && !value) throw httpError(400, `Your ${WORDS[key]} can't be empty.`);
    if (key === "birthdate" && value) value = parseBirthdate(value);
    if (key === "sex" && !SEX.includes(value)) throw httpError(400, "Please choose Male or Female.");
    if (key === "civil_status" && !CIVIL_STATUS.includes(value)) throw httpError(400, "Please choose a valid civil status.");
    if (key === "address") value = value.slice(0, 250);
    if (value !== text(account[key])) changes[key] = value;
  }
  if (!Object.keys(changes).length) throw httpError(400, "You didn't change anything.");

  const { data, error } = await supabase
    .from("account_update_requests")
    .insert({ account_id: account.account_id, brgy_id: account.brgy_id, old_values: pick(account), new_values: changes, reason: reason.slice(0, 300) })
    .select("*")
    .single();
  if (error?.code === "23505") throw httpError(400, "You already have a request waiting for review.");
  if (error) throw httpError(500, error.message);
  res.status(201).json(toItem(data));
});

router.delete("/mine", requireAuth, async (req, res) => {
  check(
    await supabase
      .from("account_update_requests")
      .delete()
      .eq("account_id", req.account.account_id)
      .eq("status", "Pending Review")
      .select("update_id"),
  );
  res.status(204).end();
});

// ---- Staff ----
async function requestFor(req) {
  const row = check(
    await supabase.from("account_update_requests").select(SELECT).eq("update_id", numericId(req.params.id, "Request")).maybeSingle(),
  );
  if (!row || !canTouchBarangay(req.account, row.brgy_id)) throw httpError(404, "Update request not found.");
  return row;
}

router.get("/", ...reviewer, async (req, res) => {
  const reviewed = req.query.status === "reviewed";
  let query = supabase.from("account_update_requests").select(SELECT).limit(100);
  query = reviewed
    ? query.in("status", REVIEWED).order("reviewed_at", { ascending: false })
    : query.eq("status", "Pending Review").order("submitted_at", { ascending: true });
  res.json(check(await scopeToBarangay(query, req.account)).map(toItem));
});

router.post("/:id/approve", ...reviewer, async (req, res) => {
  const row = await requestFor(req);
  if (row.status !== "Pending Review") throw httpError(400, "This request was already reviewed.");
  const now = new Date().toISOString();
  const won = check(
    await supabase
      .from("account_update_requests")
      .update({ status: "Approved", reviewed_at: now, reviewed_by: req.account.account_id })
      .eq("update_id", row.update_id)
      .eq("status", "Pending Review")
      .select("update_id"),
  );
  if (!won.length) throw httpError(409, "Someone else already reviewed this request.");

  const changes = Object.fromEntries(Object.entries(row.new_values).filter(([k]) => FIELDS.includes(k)));
  check(await supabase.from("accounts").update(changes).eq("account_id", row.account_id).select("account_id"));
  invalidateAccount(row.account_id);
  await notifyAccount(row.account_id, "Your account update request was approved. Your new details are saved.");
  res.json(toItem({ ...row, status: "Approved", reviewed_at: now }));
});

router.post("/:id/reject", ...reviewer, async (req, res) => {
  const row = await requestFor(req);
  const reason = text(req.body?.reason);
  if (reason.length < 5) throw httpError(400, "Please write a reason (at least 5 characters).");
  if (row.status !== "Pending Review") throw httpError(400, "This request was already reviewed.");
  const now = new Date().toISOString();
  const won = check(
    await supabase
      .from("account_update_requests")
      .update({ status: "Rejected", rejection_reason: reason.slice(0, 300), reviewed_at: now, reviewed_by: req.account.account_id })
      .eq("update_id", row.update_id)
      .eq("status", "Pending Review")
      .select("update_id"),
  );
  if (!won.length) throw httpError(409, "Someone else already reviewed this request.");
  await notifyAccount(row.account_id, `Your account update request was not approved. Reason: ${reason.slice(0, 300)}`);
  res.json(toItem({ ...row, status: "Rejected", rejection_reason: reason, reviewed_at: now }));
});

export default router;
