import { supabase } from "./supabase.js";
import { check } from "./helpers.js";
import { deletePhotosById, deleteVerificationImages, listReportPhotos, listVerificationPhotos } from "./cloudinary.js";

const ORPHAN_HOURS = 24; // a photo nobody points to is removed after this long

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
  if ((a && (a.deleted || a.failed)) || (b && b.removed) || (c && c.removedReportPhotos)) console.log("Clean-up:", { ...a, ...b, ...c });
  return { ...a, ...b, ...c };
}

export function startCleanup() {
  setTimeout(() => {
    runCleanup();
    setInterval(runCleanup, 3_600_000).unref();
  }, 60_000).unref();
}
