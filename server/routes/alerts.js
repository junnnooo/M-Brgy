import { Router } from "express";
import { supabase } from "../utils/supabase.js";
import { check, httpError, numericId, toDay, canTouchBarangay, scopeToBarangay } from "../utils/helpers.js";
import { requireAuth, requireSection, requireStaff } from "../middleware/auth.js";
import { smsEmergency } from "../utils/sms.js";

const router = Router();

// Emergency notices: The client decides which are currently active (starts_at / expires_at).
const toAlert = (a) => ({
  id: a.alert_id,
  kind: "alert",
  title: a.title,
  body: a.message,
  type: "Emergency",
  severity: a.severity,
  starts_at: a.starts_at,
  expires_at: a.expires_at,
  date: toDay(a.starts_at),
  archived: Boolean(a.archived_at),
});

// Public: archived alerts are never returned here
router.get("/", async (req, res) => {
  let query = supabase.from("alerts").select("*").is("archived_at", null).order("starts_at", { ascending: false });
  if (req.query.brgy_id) query = query.eq("brgy_id", String(req.query.brgy_id));
  res.json(check(await query).map(toAlert));
});

// Staff: archived alerts of their barangay (hidden from residents)
router.get("/archived", requireAuth, requireStaff, requireSection("announcements"), async (req, res) => {
  const query = scopeToBarangay(
    supabase.from("alerts").select("*").not("archived_at", "is", null).order("starts_at", { ascending: false }),
    req.account,
  );
  res.json(check(await query).map(toAlert));
});

router.post("/", requireAuth, requireStaff, requireSection("announcements"), async (req, res) => {
  const { title, body } = req.body ?? {};
  if (!title?.trim() || !body?.trim()) throw httpError(400, "Title and message are required.");
  if (!req.account.brgy_id) throw httpError(400, "Your account isn't assigned to a barangay.");

  const created = check(
    await supabase
      .from("alerts")
      .insert({
        title: title.trim(),
        message: body.trim(),
        severity: "Critical",
        starts_at: new Date().toISOString(),
        brgy_id: req.account.brgy_id,
        sent_by: req.account.account_id,
      })
      .select()
      .single(),
  );
  // Emergency SMS (only if the barangay turned it on). Never blocks or breaks the alert.
  const sms = await smsEmergency(supabase, req.account.brgy_id, created.title);
  res.status(201).json({ ...toAlert(created), sms });
});

// Staff: take an alert off the public board (or put it back). Needs alerts.archived_at.
router.patch("/:id/archive", requireAuth, requireStaff, requireSection("announcements"), async (req, res) => {
  const id = numericId(req.params.id, "Alert");
  const { archived } = req.body ?? {};
  if (typeof archived !== "boolean") throw httpError(400, "Send { archived: true } or { archived: false }.");

  const existing = check(
    await supabase.from("alerts").select("alert_id, brgy_id").eq("alert_id", id).maybeSingle(),
  );
  if (!existing || !canTouchBarangay(req.account, existing.brgy_id)) {
    throw httpError(404, "Alert not found.");
  }

  const updated = check(
    await supabase
      .from("alerts")
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq("alert_id", id)
      .select()
      .single(),
  );
  res.json(toAlert(updated));
});

router.delete("/:id", requireAuth, requireStaff, requireSection("announcements"), async (req, res) => {
  const id = numericId(req.params.id, "Alert");
  const existing = check(
    await supabase.from("alerts").select("alert_id, brgy_id").eq("alert_id", id).maybeSingle(),
  );
  if (!existing || !canTouchBarangay(req.account, existing.brgy_id)) {
    throw httpError(404, "Alert not found.");
  }
  // notifications.alert_id may point at this alert
  check(await supabase.from("notifications").delete().eq("alert_id", id));
  check(await supabase.from("alerts").delete().eq("alert_id", id));
  res.status(204).end();
});

export default router;