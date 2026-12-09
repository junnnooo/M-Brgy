import { Router } from "express";
import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import cloudinary, {
  MAX_REPORT_PHOTOS, REPORT_FORMATS, VERIFICATION_FORMATS, VERIFICATION_SLOTS,
  privateImageUrl, reportFolder, verificationFolder,
} from "../utils/cloudinary.js";
import { supabase } from "../utils/supabase.js";
import { canTouchBarangay, check, httpError, numericId } from "../utils/helpers.js";
import { requireActiveAccount, requireAuth, requireSection, requireStaff } from "../middleware/auth.js";

const router = Router();
const ALLOWED_TYPES = ["reports", "announcements", "profiles", "requests"];

const SIGN_LIMIT = 15;
const WINDOW_MS = 60 * 60 * 1000;
const signLog = new Map();
function limitSigning(accountId) {
  const now = Date.now();
  const recent = (signLog.get(accountId) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= SIGN_LIMIT) {
    throw httpError(429, "Too many upload attempts. Please try again in an hour.");
  }
  recent.push(now);
  signLog.set(accountId, recent);
}

router.post("/verification/sign", requireAuth, requireActiveAccount, async (req, res) => {
  const { slot } = req.body ?? {};
  if (!VERIFICATION_SLOTS.includes(slot)) throw httpError(400, "Invalid photo type.");
  if (req.isStaff) throw httpError(403, "Only residents verify their account.");
  if (req.isVerified) throw httpError(400, "Your account is already verified.");
  if (!req.account.brgy_id) throw httpError(400, "Your account has no barangay yet.");

  const lockedUntil = req.account.verification_locked_until;
  if (lockedUntil && new Date(lockedUntil) > new Date()) {
    throw httpError(403, "You can't submit new photos right now. Please try again after the waiting period.");
  }
  const pending = check(
    await supabase
      .from("verification_requests")
      .select("verification_id")
      .eq("account_id", req.account.account_id)
      .eq("status", "Pending Review")
      .maybeSingle(),
  );
  if (pending) throw httpError(400, "Your verification is already waiting for review.");

  limitSigning(req.account.account_id);

  const timestamp = Math.round(Date.now() / 1000);
  const public_id = `${verificationFolder(req.account.brgy_id, req.account.account_id)}/${slot}-${randomBytes(8).toString("hex")}`;
  const params = { timestamp, public_id, type: "authenticated", allowed_formats: VERIFICATION_FORMATS };
  const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);

  res.json({
    upload_url: `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload`,
    api_key: process.env.CLOUDINARY_API_KEY,
    signature,
    ...params,
  });
});

router.get("/verification/:id/:slot", requireAuth, requireStaff, requireSection("residents"), async (req, res) => {
  const id = numericId(req.params.id, "Verification");
  const { slot } = req.params;
  if (!VERIFICATION_SLOTS.includes(slot)) throw httpError(404, "Photo not found.");

  const row = check(
    await supabase
      .from("verification_requests")
      .select("verification_id, account_id, brgy_id, images, images_deleted_at")
      .eq("verification_id", id)
      .maybeSingle(),
  );
  if (!row || !canTouchBarangay(req.account, row.brgy_id)) throw httpError(404, "Photo not found.");

  const publicId = row.images?.[slot]?.public_id;
  const ownFolder = `${verificationFolder(row.brgy_id, row.account_id)}/`;
  if (row.images_deleted_at || !publicId || !publicId.startsWith(ownFolder)) {
    throw httpError(404, "This photo is no longer available.");
  }

  const upstream = await fetch(privateImageUrl(publicId));
  if (!upstream.ok || !upstream.body) throw httpError(404, "This photo is no longer available.");

  res.set({
    "Content-Type": upstream.headers.get("content-type") ?? "image/jpeg",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  Readable.fromWeb(upstream.body).pipe(res);
});

router.post("/report/sign", requireAuth, requireActiveAccount, async (req, res) => {
  if (req.isStaff) throw httpError(403, "Only residents send concern reports.");
  if (!req.isVerified) throw httpError(403, "Only verified residents can send concern reports.");
  limitSigning(req.account.account_id);

  const timestamp = Math.round(Date.now() / 1000);
  const public_id = `${reportFolder(req.account.account_id)}/photo-${randomBytes(8).toString("hex")}`;
  const params = { timestamp, public_id, type: "authenticated", allowed_formats: REPORT_FORMATS };
  const signature = cloudinary.utils.api_sign_request(params, process.env.CLOUDINARY_API_SECRET);

  res.json({
    upload_url: `https://api.cloudinary.com/v1_1/${process.env.CLOUDINARY_CLOUD_NAME}/image/upload`,
    api_key: process.env.CLOUDINARY_API_KEY,
    signature,
    ...params,
  });
});

router.get("/report/:id/:n", requireAuth, async (req, res) => {
  const id = numericId(req.params.id, "Report");
  const n = Number(req.params.n);
  if (!Number.isInteger(n) || n < 1 || n > MAX_REPORT_PHOTOS) throw httpError(404, "Photo not found.");

  const row = check(
    await supabase.from("reports").select("report_id, account_id, brgy_id, images").eq("report_id", id).maybeSingle(),
  );
  const allowed =
    row &&
    (row.account_id === req.account.account_id ||
      (req.isStaff && req.sections.includes("reports") && canTouchBarangay(req.account, row.brgy_id)));
  if (!allowed) throw httpError(404, "Photo not found.");

  const publicId = Array.isArray(row.images) ? row.images[n - 1]?.public_id : null;
  if (!publicId || !publicId.startsWith(`${reportFolder(row.account_id)}/`)) {
    throw httpError(404, "This photo is not available.");
  }
  const upstream = await fetch(privateImageUrl(publicId));
  if (!upstream.ok || !upstream.body) throw httpError(404, "This photo is not available.");

  res.set({
    "Content-Type": upstream.headers.get("content-type") ?? "image/jpeg",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  Readable.fromWeb(upstream.body).pipe(res);
});

router.post("/sign", requireAuth, requireActiveAccount, (req, res) => {
  const { type } = req.body ?? {};
  if (!ALLOWED_TYPES.includes(type)) throw httpError(400, "Invalid upload type");
  if (type === "announcements" && !req.isStaff) throw httpError(403, "Barangay staff access only.");
  limitSigning(req.account.account_id);

  const timestamp = Math.round(Date.now() / 1000);
  const folder = `m-brgy/${type}`;
  const signature = cloudinary.utils.api_sign_request({ timestamp, folder }, process.env.CLOUDINARY_API_SECRET);

  res.json({
    signature,
    timestamp,
    folder,
    apiKey: process.env.CLOUDINARY_API_KEY,
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
  });
});

router.delete("/", requireAuth, () => {
  throw httpError(403, "Deleting images from the browser is turned off.");
});

export default router;
