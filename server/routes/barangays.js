import { Router } from "express";
import { supabase } from "../utils/supabase.js";
import { accountsById, canTouchBarangay, check, fullName, httpError } from "../utils/helpers.js";
import { Readable } from "node:stream";
import { requireAuth, requireSuper } from "../middleware/auth.js";
import {
  VERIFICATION_ROOT, VERIFICATION_SLOTS, deleteBarangayVerificationImages, deletePhotosById, listBarangayVerificationPhotos, privateImageUrl,
} from "../utils/cloudinary.js";
import { notifyAccount } from "../utils/notify.js";
import { smsConfigured, maxPerAlert } from "../utils/sms.js";
import { wipeVerificationRecords } from "../utils/verification.js";

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ownBarangay(req) {
  const id = String(req.params.id); // 10-digit text code, never a number
  if (!/^\d{10}$/.test(id)) throw httpError(404, "Barangay not found.");
  if (!canTouchBarangay(req.account, id)) throw httpError(403, "You can only edit your own barangay.");
  return id;
}

// Barangay settings: name, hall address, office hours
//                    Super Admins save their own barangay. Only the Owner can change the name.
router.patch("/:id", requireAuth, requireSuper, async (req, res) => {
  const id = await ownBarangay(req);
  const { brgy_name, address, office_hours } = req.body ?? {};

  const changes = { address: address?.trim() ?? "", office_hours: office_hours?.trim() ?? "" };
  if (req.isAdmin) {
    if (!brgy_name?.trim()) throw httpError(400, "Barangay name is required.");
    changes.brgy_name = brgy_name.trim();
  }

  const updated = check(
    await supabase.from("barangays").update(changes).eq("brgy_id", id).select("brgy_name, address, office_hours").single(),
  );
  res.json(updated);
});

// Emergency SMS switch (Super Admin). Off by default. Needs barangays.sms_alerts (migration 005).
router.get("/:id/sms", requireAuth, requireSuper, async (req, res) => {
  const id = await ownBarangay(req);
  const r = await supabase.from("barangays").select("sms_alerts").eq("brgy_id", id).maybeSingle();
  // No column yet: show the switch as off and tell the client to run the migration
  res.json({ enabled: Boolean(r.data?.sms_alerts), ready: !r.error, configured: smsConfigured(), max: maxPerAlert() });
});

router.patch("/:id/sms", requireAuth, requireSuper, async (req, res) => {
  const id = await ownBarangay(req);
  const { enabled } = req.body ?? {};
  if (typeof enabled !== "boolean") throw httpError(400, "Send { enabled: true } or { enabled: false }.");
  const r = await supabase.from("barangays").update({ sms_alerts: enabled }).eq("brgy_id", id).select("sms_alerts").single();
  if (r.error) throw httpError(500, "Couldn't save. Run migration 005_sms_alerts.sql in Supabase first.");
  res.json({ enabled: Boolean(r.data.sms_alerts), ready: true, configured: smsConfigured(), max: maxPerAlert() });
});

// ---- Barangay Cache page: the verification photos of this barangay, one by one ----
const photoPrefix = (id) => `${VERIFICATION_ROOT}/${id}/`;
const SAFE_PID = /^[\w\-./]+$/;
const ownPhoto = (id, pid) =>
  typeof pid === "string" && pid.length < 300 && SAFE_PID.test(pid) && !pid.includes("..") && pid.startsWith(photoPrefix(id));

router.get("/:id/cache/images", requireAuth, requireSuper, async (req, res) => {
  const id = await ownBarangay(req);
  let photos;
  try {
    photos = await listBarangayVerificationPhotos(id);
  } catch (e) {
    console.error("Cache list:", e.message);
    throw httpError(502, "Couldn't reach the image service. Please try again.");
  }
  const rows = check(
    await supabase.from("verification_requests").select("verification_id, account_id, status, images").eq("brgy_id", id),
  );
  const info = new Map();
  for (const r of rows) {
    for (const slot of VERIFICATION_SLOTS) {
      const pid = r.images?.[slot]?.public_id;
      if (pid) info.set(pid, { slot, status: r.status });
    }
  }
  const owners = await accountsById(photos.map((p) => p.public_id.slice(photoPrefix(id).length).split("/")[0]));
  const list = photos
    .filter((p) => ownPhoto(id, p.public_id))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 300)
    .map((p) => {
      const who = owners[p.public_id.slice(photoPrefix(id).length).split("/")[0]];
      const i = info.get(p.public_id);
      return {
        pid: p.public_id,
        owner: fullName(who) || "Unknown account",
        slot: i?.slot ?? "",
        status: i?.status ?? "Not sent",
        created: String(p.created_at ?? "").slice(0, 10),
      };
    });
  res.json({ total: photos.length, images: list });
});

// One photo, streamed (the browser never gets a Cloudinary link). Only inside this barangay's own folder.
router.get("/:id/cache/image", requireAuth, requireSuper, async (req, res) => {
  const id = await ownBarangay(req);
  const pid = String(req.query.pid ?? "");
  if (!ownPhoto(id, pid)) throw httpError(404, "Photo not found.");
  const upstream = await fetch(privateImageUrl(pid));
  if (!upstream.ok || !upstream.body) throw httpError(404, "This photo is no longer available.");
  res.set({
    "Content-Type": upstream.headers.get("content-type") ?? "image/jpeg",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  Readable.fromWeb(upstream.body).pipe(res);
});

// Delete the photos picked on the page (or all of them with { all: true }). Only this barangay's folder.
//   - A request that was waiting for review goes to "Needs Resubmission" (not a rejection), its other photos go too
//   - A finished request just loses those photos
router.post("/:id/cache/delete-images", requireAuth, requireSuper, async (req, res) => {
  const id = await ownBarangay(req);
  const barangay = check(await supabase.from("barangays").select("brgy_name").eq("brgy_id", id).single());
  const typed = String(req.body?.confirm ?? "").trim().toLowerCase();
  if (!typed || typed !== String(barangay.brgy_name).trim().toLowerCase()) {
    throw httpError(400, "Type the barangay name exactly to confirm.");
  }

  let picked;
  if (req.body?.all === true) {
    try {
      picked = (await listBarangayVerificationPhotos(id)).map((p) => p.public_id);
    } catch (e) {
      console.error("Cache delete:", e.message);
      throw httpError(502, "Couldn't reach the image service. Nothing was changed. Please try again.");
    }
  } else {
    const list = req.body?.pids;
    if (!Array.isArray(list) || !list.length || list.length > 500) throw httpError(400, "Pick at least one photo.");
    if (!list.every((pid) => ownPhoto(id, pid))) throw httpError(400, "One of the photos is not from your barangay.");
    picked = [...new Set(list)];
  }
  const pickedSet = new Set(picked);

  // Plan the database changes first
  const rows = check(
    await supabase
      .from("verification_requests")
      .select("verification_id, account_id, status, images")
      .eq("brgy_id", id)
      .not("images", "is", null),
  );
  const plan = [];
  const toDelete = new Set(picked);
  for (const r of rows) {
    const slots = VERIFICATION_SLOTS.filter((slot) => r.images?.[slot]?.public_id);
    const hit = slots.filter((slot) => pickedSet.has(r.images[slot].public_id));
    if (!hit.length) continue;
    const waiting = r.status === "Pending Review";
    if (waiting) slots.forEach((slot) => toDelete.add(r.images[slot].public_id)); // the rest of a waiting request goes too
    const left = waiting ? [] : slots.filter((slot) => !hit.includes(slot));
    plan.push({ row: r, waiting, left });
  }

  let removed;
  try {
    removed = await deletePhotosById([...toDelete]);
  } catch (e) {
    console.error("Cache delete:", e.message);
    throw httpError(502, "Couldn't reach the image service. Nothing was changed. Please try again.");
  }

  const now = new Date().toISOString();
  let reset = 0;
  for (const { row, waiting, left } of plan) {
    const keep = left.length ? Object.fromEntries(left.map((slot) => [slot, row.images[slot]])) : null;
    const change = { images: keep, ...(keep ? {} : { images_deleted_at: now }) };
    if (waiting) {
      Object.assign(change, {
        status: "Needs Resubmission",
        rejection_reason: "The barangay cleared the saved photos. Please send your photos again. This does not count as a rejection.",
        reviewed_at: now,
        reviewed_by: req.account.account_id,
      });
    }
    check(await supabase.from("verification_requests").update(change).eq("verification_id", row.verification_id).select("verification_id"));
    if (waiting) {
      reset += 1;
      await notifyAccount(row.account_id, "The barangay cleared the saved photos, so please send your ID and selfie again. This does not count as a rejection.");
    }
  }
  res.json({ images_removed: removed, requests_reset: reset });
});

// Clean-up card in Barangay Settings: how many deleted accounts are waiting to be removed for good
router.get("/:id/cleanup", requireAuth, requireSuper, async (req, res) => {
  const id = await ownBarangay(req);
  const { count, error } = await supabase
    .from("accounts")
    .select("account_id", { count: "exact", head: true })
    .eq("brgy_id", id)
    .not("deleted_at", "is", null);
  if (error) throw httpError(500, error.message);
  res.json({ deleted_accounts: count ?? 0 });
});

// The list behind "Deleted accounts" in Clear Cache: ONLY the deleted accounts of this barangay (the id in the
// address is checked against the Super Admin's own barangay first, so no other barangay can ever be listed)
router.get("/:id/deleted-accounts", requireAuth, requireSuper, async (req, res) => {
  const id = await ownBarangay(req);
  const rows = check(
    await supabase
      .from("accounts")
      .select("account_id, first_name, middle_name, last_name, role_id, brgy_id, deleted_at")
      .eq("brgy_id", id)
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(500),
  );
  res.json(
    rows
      .filter((a) => a.brgy_id === id) // second check, in case a query is ever changed
      .map((a) => ({ id: a.account_id, name: fullName(a) || "(no name)", kind: a.role_id === 2 ? "Staff" : "Resident", deleted: String(a.deleted_at).slice(0, 10) })),
  );
});

// Remove the deleted accounts of this barangay for good. "Delete account" only marks the account as deleted
// (the row stays for the records). This takes the row out of the database.
//   - Their document requests go with them (the database rule), their concern reports stay without a name
//   - Verification photos, warnings, appeals, update requests and notifications of the account are removed first
//   - An account that other records still need is kept and counted, nothing else is touched
//   - Only accounts that are already deleted, in your own barangay. Active accounts are never touched
const PURGE_LIMIT = 500;
const ACTOR_COLUMNS = [
  ["account_warnings", "issued_by"],
  ["account_warnings", "cleared_by"],
  ["account_appeals", "responded_by"],
  ["verification_requests", "reviewed_by"],
  ["account_update_requests", "reviewed_by"],
];

router.post("/:id/purge-deleted", requireAuth, requireSuper, async (req, res) => {
  const id = await ownBarangay(req);
  const barangay = check(await supabase.from("barangays").select("brgy_name").eq("brgy_id", id).single());
  const typed = String(req.body?.confirm ?? "").trim().toLowerCase();
  if (!typed || typed !== String(barangay.brgy_name).trim().toLowerCase()) {
    throw httpError(400, "Type the barangay name exactly to confirm.");
  }

  // ids = only these deleted accounts (picked on the Barangay Cache page). No ids = every deleted account of this barangay.
  let ids = null;
  if (req.body?.ids !== undefined) {
    if (!Array.isArray(req.body.ids) || req.body.ids.length > PURGE_LIMIT || !req.body.ids.every((x) => UUID.test(String(x)))) {
      throw httpError(400, "Pick the accounts again.");
    }
    ids = req.body.ids.map(String);
  }
  let pick = supabase
    .from("accounts")
    .select("account_id")
    .eq("brgy_id", id)
    .not("deleted_at", "is", null)
    .limit(PURGE_LIMIT);
  if (ids) pick = pick.in("account_id", ids);
  const rows = ids && !ids.length ? [] : check(await pick);

  let removed = 0;
  let kept = 0;
  for (const { account_id: acc } of rows) {
    try {
      await wipeVerificationRecords(acc); // photos in Cloudinary first, then the rows
      check(await supabase.from("account_update_requests").delete().eq("account_id", acc).select("update_id"));
      check(await supabase.from("notifications").delete().eq("account_id", acc));
      check(await supabase.from("account_warnings").delete().eq("account_id", acc).select("warning_id"));
      check(await supabase.from("account_appeals").delete().eq("account_id", acc).select("appeal_id"));
      // Things this account did to others (reviewed, warned...): the history stays, the name is taken off
      for (const [table, column] of ACTOR_COLUMNS) {
        await supabase.from(table).update({ [column]: null }).eq(column, acc);
      }
      const gone = await supabase
        .from("accounts")
        .delete()
        .eq("account_id", acc)
        .eq("brgy_id", id) // safety: only this barangay
        .not("deleted_at", "is", null) // safety: never an active account
        .select("account_id");
      if (gone.error) throw new Error(gone.error.message);
      if (!gone.data?.length) continue;
      removed += 1;
      // The closed login too (it may already be gone: that is fine)
      const { error } = await supabase.auth.admin.deleteUser(acc);
      if (error && !/not.?found/i.test(error.message)) console.error("Purge: login of", acc, error.message);
    } catch (e) {
      kept += 1;
      console.error("Purge: kept", acc, e.message);
    }
  }
  res.json({ removed, kept, more: rows.length >= PURGE_LIMIT });
});

router.post("/:id/clear-cache", requireAuth, requireSuper, async (req, res) => {
  const id = await ownBarangay(req);
  const barangay = check(await supabase.from("barangays").select("brgy_name").eq("brgy_id", id).single());
  const typed = String(req.body?.confirm ?? "").trim().toLowerCase();
  if (!typed || typed !== String(barangay.brgy_name).trim().toLowerCase()) {
    throw httpError(400, "Type the barangay name exactly to confirm.");
  }

  let removed;
  try {
    removed = await deleteBarangayVerificationImages(id);
  } catch (e) {
    console.error("Clear Cache:", e.message);
    throw httpError(502, "Couldn't reach the image service. Nothing was changed. Please try again.");
  }

  const now = new Date().toISOString();
  const waiting = check(
    await supabase
      .from("verification_requests")
      .update({
        status: "Needs Resubmission",
        rejection_reason: "The barangay cleared the saved photos. Please send your photos again. This does not count as a rejection.",
        reviewed_at: now,
        reviewed_by: req.account.account_id,
        images: null,
        images_deleted_at: now,
      })
      .eq("brgy_id", id)
      .eq("status", "Pending Review")
      .select("verification_id, account_id"),
  );
  // Finished requests that still had photos: only mark the photos as gone
  check(
    await supabase
      .from("verification_requests")
      .update({ images: null, images_deleted_at: now })
      .eq("brgy_id", id)
      .not("images", "is", null)
      .select("verification_id"),
  );
  for (const row of waiting) {
    await notifyAccount(row.account_id, "The barangay cleared the saved photos, so please send your ID and selfie again. This does not count as a rejection.");
  }
  res.json({ images_removed: removed, requests_reset: waiting.length });
});

export default router;
