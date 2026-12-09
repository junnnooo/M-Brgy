import { supabase } from "./supabase.js";
import { check, httpError } from "./helpers.js";
import { deleteVerificationImages } from "./cloudinary.js";

// ---- Rules (change them here, nowhere else) ----
export const MAX_REJECTIONS = 3; // rejected submissions in a row before the waiting period
export const LOCK_DAYS = 3; // waiting period after the last rejection
export const KEEP_DAYS = 3; // photos are kept this long after a decision

export const ID_TYPES = [
  "Philippine National ID",
  "Driver's License",
  "Philippine Passport",
  "UMID / SSS / GSIS",
  "PRC ID",
  "Others",
];

export const NO_BACK_TYPES = ["Philippine Passport", "Others"];

export const SEX = ["Male", "Female"];
export const CIVIL_STATUS = ["Single", "Married", "Widowed", "Separated", "Annulled"];

export const REQUIRED_FIELDS = {
  first_name: "first name",
  last_name: "last name",
  address: "home address",
  contact_number: "contact number",
  birthdate: "birthdate",
  sex: "sex",
  civil_status: "civil status",
};
export const LOCKED_FIELDS = ["first_name", "middle_name", "last_name", "address", "birthdate", "sex", "civil_status"];

export const addDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString();

const PHONE = /^(09\d{9}|\+639\d{9})$/;
export const cleanPhone = (value) => String(value ?? "").replace(/[\s-]/g, "");
export const isPhone = (value) => PHONE.test(cleanPhone(value));

export function parseBirthdate(value) {
  const text = String(value ?? "").trim();
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  const real = d && d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  if (!real || d > new Date() || +m[1] < 1900) throw httpError(400, "Please enter a real birthdate.");
  return text;
}

export const missingProfileFields = (account) =>
  Object.entries(REQUIRED_FIELDS)
    .filter(([key]) => !String(account?.[key] ?? "").trim())
    .map(([, label]) => label);

export const profileSnapshot = (a) => ({
  first_name: a.first_name,
  middle_name: a.middle_name ?? "",
  last_name: a.last_name,
  email: a.email,
  address: a.address,
  contact_number: a.contact_number,
  birthdate: a.birthdate,
  sex: a.sex,
  civil_status: a.civil_status,
});

export function changesLockedField(body, account) {
  const text = (v) => String(v ?? "").trim();
  return LOCKED_FIELDS.some((key) => body[key] !== undefined && text(account[key]) !== "" && text(body[key]) !== text(account[key]));
}

export const pendingRequestOf = async (accountId) =>
  check(
    await supabase
      .from("verification_requests")
      .select("verification_id, submitted_at, id_type")
      .eq("account_id", accountId)
      .eq("status", "Pending Review")
      .maybeSingle(),
  );

export async function wipeVerificationRecords(accountId) {
  const rows = check(
    await supabase.from("verification_requests").select("verification_id, images").eq("account_id", accountId),
  );
  const done = [];
  const stuck = [];
  for (const row of rows) {
    try {
      if (row.images) await deleteVerificationImages(row.images);
      done.push(row.verification_id);
    } catch (e) {
      console.error("Couldn't delete verification photos:", e.message);
      stuck.push(row.verification_id);
    }
  }
  if (done.length) {
    check(await supabase.from("verification_requests").delete().in("verification_id", done).select("verification_id"));
  }
  if (stuck.length) {
    check(
      await supabase
        .from("verification_requests")
        .update({ profile_snapshot: {}, other_id_name: null, proof_name: null, delete_after: new Date().toISOString() })
        .in("verification_id", stuck)
        .select("verification_id"),
    );
  }
}
