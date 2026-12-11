import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

// Verification photos (IDs, selfies, proof of residency) are stored as type "authenticated":
// they have no public link and can only be fetched with a signature made by this server.
export const VERIFICATION_ROOT = "m-brgy/verification";
export const VERIFICATION_SLOTS = ["front", "back", "selfie", "proof"];
export const VERIFICATION_FORMATS = "jpg,jpeg,png,webp";
export const MAX_VERIFICATION_BYTES = 5 * 1024 * 1024;

// Photos of concern reports (1 to 3 per report). Private as well: only the resident and barangay staff see them.
// Barangay profile pictures (public, one per barangay, replaced when a new one is uploaded)
export const LOGO_ROOT = "m-brgy/logos";
export const LOGO_FORMATS = "jpg,jpeg,png,webp";
export const logoPublicId = (brgyId) => `${LOGO_ROOT}/${brgyId}`;

export const REPORT_ROOT = "m-brgy/reports";
export const REPORT_FORMATS = "jpg,jpeg,png,webp";
export const MAX_REPORT_PHOTOS = 3;
export const MAX_REPORT_BYTES = 5 * 1024 * 1024;
export const reportFolder = (accountId) => `${REPORT_ROOT}/${accountId}`;

export const verificationFolder = (brgyId, accountId) => `${VERIFICATION_ROOT}/${brgyId}/${accountId}`;

// Signed server-side URL. Never send it to the browser: the server streams the image instead.
export const privateImageUrl = (publicId) =>
  cloudinary.url(publicId, { type: "authenticated", resource_type: "image", sign_url: true, secure: true });

// What Cloudinary actually stored (used at submit time to check size and format).
export async function inspectPrivateImage(publicId) {
  const r = await cloudinary.api.resource(publicId, { type: "authenticated", resource_type: "image" });
  return { public_id: r.public_id, format: r.format, bytes: r.bytes, width: r.width, height: r.height };
}

// Deletes the photos listed in verification_requests.images ({ front: { public_id }, ... }).
// Returns how many Cloudinary reported as deleted or already gone.
export async function deleteVerificationImages(images) {
  const ids = Object.values(images ?? {}).map((i) => i?.public_id).filter(Boolean);
  if (!ids.length) return 0;
  const result = await cloudinary.api.delete_resources(ids, {
    type: "authenticated",
    resource_type: "image",
    invalidate: true,
  });
  return Object.values(result.deleted ?? {}).filter((s) => ["deleted", "not_found"].includes(s)).length;
}

// Clear Cache (testing): removes every verification photo of ONE barangay. Nothing else is touched.
// Cloudinary deletes up to 1000 files per call, so it repeats until nothing is left. Returns how many were removed.
export async function deleteBarangayVerificationImages(brgyId) {
  if (!/^\d{10}$/.test(String(brgyId))) throw new Error("Invalid barangay id.");
  let removed = 0;
  for (let round = 0; round < 20; round++) {
    const result = await cloudinary.api.delete_resources_by_prefix(`${VERIFICATION_ROOT}/${brgyId}/`, {
      type: "authenticated",
      resource_type: "image",
      invalidate: true,
    });
    removed += Object.values(result.deleted ?? {}).filter((s) => s === "deleted").length;
    if (!result.partial) break;
  }
  return removed;
}

// Every verification photo in Cloudinary: [{ public_id, created_at }]. Used to find photos nobody points to.
export const listVerificationPhotos = (maxPages = 10) => listPrivatePhotos(`${VERIFICATION_ROOT}/`, maxPages);
// Same for the photos of concern reports.
export const listReportPhotos = (maxPages = 10) => listPrivatePhotos(`${REPORT_ROOT}/`, maxPages);

async function listPrivatePhotos(prefix, maxPages) {
  const out = [];
  let cursor;
  for (let page = 0; page < maxPages; page++) {
    const r = await cloudinary.api.resources({
      type: "authenticated",
      resource_type: "image",
      prefix,
      max_results: 500,
      next_cursor: cursor,
    });
    out.push(...(r.resources ?? []).map((x) => ({ public_id: x.public_id, created_at: x.created_at })));
    cursor = r.next_cursor;
    if (!cursor) break;
  }
  return out;
}

// Every verification photo of ONE barangay (Barangay Cache page): [{ public_id, created_at }]
export function listBarangayVerificationPhotos(brgyId, maxPages = 10) {
  if (!/^\d{10}$/.test(String(brgyId))) throw new Error("Invalid barangay id.");
  return listPrivatePhotos(`${VERIFICATION_ROOT}/${brgyId}/`, maxPages);
}

// Deletes photos by public_id (100 at a time). Returns how many were removed.
export async function deletePhotosById(ids) {
  let removed = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const r = await cloudinary.api.delete_resources(ids.slice(i, i + 100), {
      type: "authenticated",
      resource_type: "image",
      invalidate: true,
    });
    removed += Object.values(r.deleted ?? {}).filter((s) => s === "deleted").length;
  }
  return removed;
}

export default cloudinary;
