import { Router } from "express";
import { supabase } from "../utils/supabase.js";
import { canTouchBarangay, check, httpError } from "../utils/helpers.js";
import { requireAuth, requireSuper } from "../middleware/auth.js";
import { deleteBarangayVerificationImages } from "../utils/cloudinary.js";
import { notifyAccount } from "../utils/notify.js";

const router = Router();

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
