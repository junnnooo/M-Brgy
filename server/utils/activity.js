// Activity Log: one central place records what people did, so no route has to be edited one by one.
//   app.use("/api", activityLogger)  must come BEFORE the routers in server/index.js.
// It only looks at requests that changed something (POST, PATCH, PUT, DELETE) and finished without an error.
// Nothing here can break a request: if the log can't be saved, the error is only printed.
// Passwords, tokens and temporary passwords are never saved.
import { supabase } from "./supabase.js";
import { fullName } from "./helpers.js";

export const CATEGORIES = [
  "Sign-in & Security",
  "Accounts",
  "Document requests",
  "Concern reports",
  "Announcements & Alerts",
  "Settings & Cache",
];
export const KEEP_DAYS = 30;

const ROLE = { 1: "Resident", 2: "Staff", 3: "Super Admin", 4: "Owner" };
const cut = (v, n = 200) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim().slice(0, n));
const some = (...x) => x.filter(Boolean).join(" · ");

// ---- small lookups (names are saved as text so the log still reads well after an account is deleted) ----
const accountName = async (id) => {
  if (!id) return "";
  const r = await supabase.from("accounts").select("first_name, middle_name, last_name").eq("account_id", id).maybeSingle();
  return fullName(r.data) || "";
};
const nameOfVerification = async (id) => {
  const r = await supabase.from("verification_requests").select("account_id").eq("verification_id", id).maybeSingle();
  return accountName(r.data?.account_id);
};
const nameOfUpdateRequest = async (id) => {
  const r = await supabase.from("account_update_requests").select("account_id").eq("update_id", id).maybeSingle();
  return accountName(r.data?.account_id);
};
const titleOf = (table, idCol, titleCol) => async (id) => {
  const r = await supabase.from(table).select(titleCol).eq(idCol, id).maybeSingle();
  return r.data?.[titleCol] || "";
};
const announcementTitle = titleOf("announcements", "announcement_id", "title");
const alertTitle = titleOf("alerts", "alert_id", "title");
const refOf = (table, idCol) => async (id) => {
  const r = await supabase.from(table).select("ref_no").eq(idCol, id).maybeSingle();
  return r.data?.ref_no || "";
};
const requestRef = refOf("requests", "request_id");
const reportRef = refOf("reports", "report_id");

// ---- the rules: method + path (without /api) -> what to write ----
//   who:   "resident" or "staff" = only log when the actor has that kind of account (default: anybody)
//   pre:   (id) => name, read BEFORE the request runs (needed when the row is deleted by the request)
//   build: ({ m, body, req, res, name }) => { action, type, id, name, details }
const archived = (req) => (req.body?.archived ? "Archived" : "Restored");
export const RULES = [
  // Sign-in & Security
  { method: "POST", re: /^\/auth\/login$/, category: "Sign-in & Security", who: "staff", actorByEmail: true,
    build: () => ({ action: "Signed in" }) },
  { method: "POST", re: /^\/auth\/change-password$/, category: "Sign-in & Security", who: "staff",
    build: () => ({ action: "Changed their password" }) },
  { method: "PATCH", re: /^\/auth\/me$/, category: "Sign-in & Security", who: "staff",
    build: () => ({ action: "Updated their own account details" }) },

  // Accounts
  { method: "POST", re: /^\/auth\/signup$/, category: "Accounts", actorByEmail: true,
    build: ({ req }) => ({ action: "Created a resident account", type: "Account", name: cut(req.body?.email, 80) }) },
  { method: "PATCH", re: /^\/accounts\/([^/]+)\/verification$/, category: "Accounts", target: "account",
    build: ({ req }) => ({ action: req.body?.verified ? "Marked a resident as verified (on-site)" : "Revoked a resident's verification", type: "Resident" }) },
  { method: "POST", re: /^\/accounts\/([^/]+)\/warnings$/, category: "Accounts", target: "account",
    build: ({ req }) => ({ action: "Sent a warning", type: "Resident", details: cut(req.body?.reason) }) },
  { method: "POST", re: /^\/accounts\/([^/]+)\/warnings\/[^/]+\/lift$/, category: "Accounts", target: "account",
    build: () => ({ action: "Lifted a warning", type: "Resident" }) },
  { method: "DELETE", re: /^\/accounts\/([^/]+)\/warnings\/[^/]+$/, category: "Accounts", target: "account",
    build: () => ({ action: "Deleted a warning from the history", type: "Resident" }) },
  { method: "POST", re: /^\/accounts\/([^/]+)\/deactivate$/, category: "Accounts", target: "account",
    build: ({ req }) => ({ action: "Deactivated an account", type: "Resident", details: cut(req.body?.reason) }) },
  { method: "POST", re: /^\/accounts\/([^/]+)\/reactivate$/, category: "Accounts", target: "account",
    build: () => ({ action: "Reactivated an account", type: "Resident" }) },
  { method: "POST", re: /^\/accounts\/([^/]+)\/appeal\/deny$/, category: "Accounts", target: "account",
    build: ({ req }) => ({ action: "Denied an appeal", type: "Resident", details: cut(req.body?.reason) }) },
  { method: "POST", re: /^\/accounts\/me\/appeal$/, category: "Accounts", who: "resident",
    build: () => ({ action: "Sent an appeal" }) },
  { method: "POST", re: /^\/super\/staff$/, category: "Accounts",
    build: ({ req }) => ({ action: "Created a staff account", type: "Staff", name: cut(`${req.body?.first_name ?? ""} ${req.body?.last_name ?? ""}`, 80), details: cut(req.body?.email, 80) }) },
  { method: "PUT", re: /^\/super\/staff\/([^/]+)\/permissions$/, category: "Accounts", target: "account",
    build: ({ req }) => ({ action: "Changed staff permissions", type: "Staff", details: Array.isArray(req.body?.sections) ? (req.body.sections.length ? "Allowed: " + req.body.sections.join(", ") : "Allowed: nothing") : "" }) },
  { method: "POST", re: /^\/super\/accounts\/([^/]+)\/reset-password$/, category: "Accounts", target: "account",
    build: () => ({ action: "Reset a password", type: "Account" }) },
  { method: "DELETE", re: /^\/super\/accounts\/([^/]+)$/, category: "Accounts", target: "account",
    build: () => ({ action: "Deleted an account", type: "Account" }) },
  { method: "POST", re: /^\/verification\/submit$/, category: "Accounts", who: "resident",
    build: () => ({ action: "Sent verification photos" }) },
  { method: "POST", re: /^\/verification\/([^/]+)\/approve$/, category: "Accounts", lookup: nameOfVerification,
    build: () => ({ action: "Approved an online verification", type: "Resident" }) },
  { method: "POST", re: /^\/verification\/([^/]+)\/reject$/, category: "Accounts", lookup: nameOfVerification,
    build: ({ req }) => ({ action: "Rejected an online verification", type: "Resident", details: cut(req.body?.reason) }) },
  { method: "POST", re: /^\/account-updates$/, category: "Accounts", who: "resident",
    build: () => ({ action: "Asked to change their details" }) },
  { method: "DELETE", re: /^\/account-updates\/mine$/, category: "Accounts", who: "resident",
    build: () => ({ action: "Cancelled their details change request" }) },
  { method: "POST", re: /^\/account-updates\/([^/]+)\/approve$/, category: "Accounts", lookup: nameOfUpdateRequest,
    build: () => ({ action: "Approved a details change", type: "Resident" }) },
  { method: "POST", re: /^\/account-updates\/([^/]+)\/reject$/, category: "Accounts", lookup: nameOfUpdateRequest,
    build: ({ req }) => ({ action: "Rejected a details change", type: "Resident", details: cut(req.body?.reason) }) },

  // Document requests
  { method: "POST", re: /^\/requests$/, category: "Document requests", who: "resident",
    build: ({ body }) => ({ action: "Submitted a document request", type: "Request", name: some(body?.ref, body?.type) }) },
  { method: "PATCH", re: /^\/requests\/([^/]+)\/status$/, category: "Document requests", lookup: requestRef,
    build: ({ req, body, name }) => ({ action: `Changed a document request to ${cut(body?.status || req.body?.status, 40)}`, type: "Request", name: some(body?.ref || name, body?.type), details: cut(req.body?.reason || req.body?.remark) }) },
  { method: "PATCH", re: /^\/requests\/([^/]+)\/archive$/, category: "Document requests", lookup: requestRef,
    build: ({ req, body, name }) => ({ action: `${archived(req)} a document request`, type: "Request", name: some(body?.ref || name, body?.type) }) },

  // Concern reports
  { method: "POST", re: /^\/reports$/, category: "Concern reports", who: "resident",
    build: ({ body }) => ({ action: "Submitted a concern report", type: "Report", name: some(body?.ref, body?.category) }) },
  { method: "PATCH", re: /^\/reports\/([^/]+)\/status$/, category: "Concern reports", lookup: reportRef,
    build: ({ req, body, name }) => ({ action: `Changed a concern report to ${cut(body?.status || req.body?.status, 40)}`, type: "Report", name: some(body?.ref || name, body?.category), details: cut(req.body?.reason || req.body?.remark) }) },
  { method: "PATCH", re: /^\/reports\/([^/]+)\/archive$/, category: "Concern reports", lookup: reportRef,
    build: ({ req, body, name }) => ({ action: `${archived(req)} a concern report`, type: "Report", name: some(body?.ref || name, body?.category) }) },

  // Announcements & Alerts
  { method: "POST", re: /^\/announcements$/, category: "Announcements & Alerts",
    build: ({ body, req }) => ({ action: `Posted ${/^[aeiou]/i.test(req.body?.type || "A") ? "an" : "a"} ${cut(req.body?.type || "Announcement", 30).toLowerCase()}`, type: "Announcement", name: cut(body?.title, 120) }) },
  { method: "PATCH", re: /^\/announcements\/([^/]+)\/archive$/, category: "Announcements & Alerts", lookup: announcementTitle,
    build: ({ req, body, name }) => ({ action: `${archived(req)} an announcement`, type: "Announcement", name: cut(body?.title || name, 120) }) },
  { method: "DELETE", re: /^\/announcements\/([^/]+)$/, category: "Announcements & Alerts", lookup: announcementTitle, pre: true,
    build: ({ name }) => ({ action: "Deleted an announcement", type: "Announcement", name: cut(name, 120) }) },
  { method: "POST", re: /^\/alerts$/, category: "Announcements & Alerts",
    build: ({ body }) => {
      const s = body?.sms;
      const sms = !s || s.status === "off" ? "" : s.status === "sent" ? `SMS sent to ${s.sent}${s.total > s.sent ? " of " + s.total : ""}` : s.status === "none" ? "SMS: no valid numbers" : "SMS could not be sent";
      return { action: "Posted an Emergency alert", type: "Alert", name: cut(body?.title, 120), details: sms };
    } },
  { method: "PATCH", re: /^\/alerts\/([^/]+)\/archive$/, category: "Announcements & Alerts", lookup: alertTitle,
    build: ({ req, body, name }) => ({ action: `${archived(req)} an Emergency alert`, type: "Alert", name: cut(body?.title || name, 120) }) },
  { method: "DELETE", re: /^\/alerts\/([^/]+)$/, category: "Announcements & Alerts", lookup: alertTitle, pre: true,
    build: ({ name }) => ({ action: "Deleted an Emergency alert", type: "Alert", name: cut(name, 120) }) },

  // Settings & Cache
  { method: "PATCH", re: /^\/barangays\/(\d{10})$/, category: "Settings & Cache",
    build: () => ({ action: "Saved the barangay settings", type: "Settings" }) },
  { method: "PATCH", re: /^\/barangays\/(\d{10})\/sms$/, category: "Settings & Cache",
    build: ({ req }) => ({ action: `Turned Emergency SMS ${req.body?.enabled ? "on" : "off"}`, type: "Settings" }) },
  { method: "POST", re: /^\/barangays\/(\d{10})\/clear-cache$/, category: "Settings & Cache",
    build: ({ body }) => ({ action: "Cleared the verification photos", type: "Cache", details: body ? `${body.images_removed ?? 0} images` : "" }) },
  { method: "POST", re: /^\/barangays\/(\d{10})\/cache\/delete-images$/, category: "Settings & Cache",
    build: ({ req, body }) => ({ action: req.body?.all === true ? "Deleted all cached images" : "Deleted cached images", type: "Cache", details: body ? `${body.images_removed ?? 0} images${body.requests_reset ? `, ${body.requests_reset} request(s) sent back to residents` : ""}` : "" }) },
  { method: "POST", re: /^\/barangays\/(\d{10})\/purge-deleted$/, category: "Settings & Cache",
    build: ({ req, body }) => ({ action: Array.isArray(req.body?.ids) ? "Removed picked deleted accounts for good" : "Removed all deleted accounts for good", type: "Cache", details: body ? `${body.removed ?? 0} removed${body.kept ? `, ${body.kept} kept` : ""}` : "" }) },
];

const pathOf = (req) => String(req.originalUrl || "").split("?")[0].replace(/^\/api/, "").replace(/\/+$/, "") || "/";
export const ruleFor = (method, path) => RULES.map((rule) => ({ rule, m: rule.method === method ? path.match(rule.re) : null })).find((x) => x.m);

export async function saveLog(row) {
  try {
    const { error } = await supabase.from("activity_logs").insert(row);
    if (error) console.error("Activity log:", error.message);
  } catch (e) {
    console.error("Activity log:", e.message);
  }
}

async function actorOf(req, rule) {
  if (req.account) {
    const a = req.account;
    return { id: a.account_id, name: fullName(a) || a.email || "", role_id: a.role_id, brgy_id: a.brgy_id ?? null };
  }
  if (rule.actorByEmail) {
    // sign-in and sign-up have no logged-in account yet: find them by the email they sent
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    if (!email) return null;
    const r = await supabase.from("accounts").select("account_id, first_name, middle_name, last_name, role_id, brgy_id, deleted_at").eq("email", email).maybeSingle();
    if (!r.data || r.data.deleted_at) return null;
    return { id: r.data.account_id, name: fullName(r.data), role_id: r.data.role_id, brgy_id: r.data.brgy_id ?? null };
  }
  return null;
}

export function activityLogger(req, res, next) {
  if (!["POST", "PATCH", "PUT", "DELETE"].includes(req.method)) return next();
  const hit = ruleFor(req.method, pathOf(req));
  if (!hit) return next();
  const { rule, m } = hit;

  // keep the JSON the route answered with (for names, refs, counts). It is only read, never changed.
  let body;
  const json = res.json.bind(res);
  res.json = (b) => ((body = b), json(b));

  // a deleted row has no name afterwards, so read it first
  const id = m[1];
  const before = rule.pre && rule.lookup && id ? Promise.resolve(rule.lookup(id)).catch(() => "") : null;

  res.on("finish", () => {
    if (res.statusCode >= 400) return;
    (async () => {
      const actor = await actorOf(req, rule);
      if (!actor) return;
      if (rule.who === "staff" && actor.role_id < 2) return;
      if (rule.who === "resident" && actor.role_id !== 1) return;
      let name = before ? await before : "";
      let target = "";
      if (!name && rule.lookup && id) name = await rule.lookup(id).catch(() => "");
      if (rule.target === "account" && id) target = (await accountName(id).catch(() => "")) || (body?.name ?? "");
      const built = rule.build({ req, res, body, name, m });
      await saveLog({
        brgy_id: actor.brgy_id,
        actor_id: actor.id,
        actor_name: cut(actor.name, 120),
        actor_role: ROLE[actor.role_id] ?? "",
        category: rule.category,
        action: built.action,
        target_type: built.type ?? null,
        target_id: id ?? null,
        target_name: cut(target || built.name || (rule.lookup ? name : ""), 160) || null,
        details: cut(built.details, 300) || null,
      });
    })().catch((e) => console.error("Activity log:", e.message));
  });
  next();
}

// Called by the hourly clean-up: entries older than KEEP_DAYS are deleted
export async function purgeOldActivity() {
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
  const { data, error } = await supabase.from("activity_logs").delete().lt("created_at", cutoff).select("log_id");
  if (error) throw new Error(error.message);
  return { removedLogs: data?.length ?? 0 };
}
