import { supabase } from "./supabase.js";
import { check } from "./helpers.js";
import { purgeOldActivity } from "./activity.js";
import { deletePhotosById, deleteVerificationImages, listReportPhotos, listVerificationPhotos } from "./cloudinary.js";

// Clean-up of verification photos. Runs on its own every hour (see startCleanup).
const ORPHAN_HOURS = 24; // a photo nobody points to is removed after this long

// 1) Photos of requests that were approved or rejected more than 3 days ago (delete_after has passed).
//    A row whose photos can't be deleted (Cloudinary down) stays and is tried again next hour.
export async function sweepVerificationPhotos() {
  const rows = check(
    await supabase
      .from("verification_requests")
      .select("verification_id, images")
      .not("images", "is", null)
      .is("images_deleted_at", null)
      .lte("delete_after", new Date().toISOString())
      .limit(100),
  );
  let deleted = 0;
  let failed = 0;
  for (const row of rows) {
    try {
      await deleteVerificationImages(row.images);
      check(
        await supabase
          .from("verification_requests")
          .update({ images: null, images_deleted_at: new Date().toISOString() })
          .eq("verification_id", row.verification_id)
          .select("verification_id"),
      );
      deleted++;
    } catch (e) {
      failed++;
      console.error("Clean-up: couldn't delete photos of request", row.verification_id, e.message);
    }
  }
  return { deleted, failed };
}

// 2) Photos that were uploaded but never sent with a request (the resident closed the page), older than 24 hours.
export async function sweepOrphanPhotos() {
  const photos = await listVerificationPhotos();
  const limit = Date.now() - ORPHAN_HOURS * 3_600_000;
  const old = photos.filter((p) => new Date(p.created_at).getTime() < limit);
  if (!old.length) return { removed: 0 };

  const rows = check(await supabase.from("verification_requests").select("images").not("images", "is", null));
  const used = new Set(rows.flatMap((r) => Object.values(r.images ?? {}).map((i) => i?.public_id)));
  const orphans = old.map((p) => p.public_id).filter((id) => !used.has(id));
  return { removed: orphans.length ? await deletePhotosById(orphans) : 0 };
}

// 3) Same for concern report photos: uploaded but never attached to a report, older than 24 hours.
export async function sweepOrphanReportPhotos() {
  const photos = await listReportPhotos();
  const limit = Date.now() - ORPHAN_HOURS * 3_600_000;
  const old = photos.filter((p) => new Date(p.created_at).getTime() < limit);
  if (!old.length) return { removedReportPhotos: 0 };

  const rows = check(await supabase.from("reports").select("images").not("images", "is", null));
  const used = new Set(rows.flatMap((r) => (r.images ?? []).map((i) => i?.public_id)));
  const orphans = old.map((p) => p.public_id).filter((id) => !used.has(id));
  return { removedReportPhotos: orphans.length ? await deletePhotosById(orphans) : 0 };
}

export async function runCleanup() {
  const a = await sweepVerificationPhotos().catch((e) => (console.error("Clean-up:", e.message), null));
  const b = await sweepOrphanPhotos().catch((e) => (console.error("Clean-up:", e.message), null));
  const c = await sweepOrphanReportPhotos().catch((e) => (console.error("Clean-up:", e.message), null));
  const d = await purgeOldActivity().catch((e) => (console.error("Clean-up:", e.message), null)); // Activity Log: older than 30 days
  if ((d && d.removedLogs) || (a && (a.deleted || a.failed)) || (b && b.removed) || (c && c.removedReportPhotos)) console.log("Clean-up:", { ...a, ...b, ...c, ...d });
  return { ...a, ...b, ...c, ...d };
}

// First run 1 minute after the server starts, then every hour.
export function startCleanup() {
  setTimeout(() => {
    runCleanup();
    setInterval(runCleanup, 3_600_000).unref();
  }, 60_000).unref();
}
