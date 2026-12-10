import { Router } from "express";
import { supabase } from "../utils/supabase.js";
import { check, httpError } from "../utils/helpers.js";
import { requireAuth, requireSuper } from "../middleware/auth.js";
import { CATEGORIES, KEEP_DAYS } from "../utils/activity.js";

const router = Router();
const PAGE = 50;

// Search: letters, numbers and email characters only, so it can never break the filter below
const cleanSearch = (value) =>
  String(value ?? "").trim().slice(0, 60).replace(/[^\p{L}\p{N}@.\-_ ]/gu, "");

// Super Admin: the log of their own barangay. Owner: every barangay.
//   ?category=Accounts  ?search=maria  ?before=<log_id> (the next page)  ?brgy_id=<id> (Owner only)
router.get("/", requireAuth, requireSuper, async (req, res) => {
  if (!req.isAdmin && !req.account.brgy_id) throw httpError(403, "Your account has no barangay assigned.");

  let query = supabase.from("activity_logs").select("*").order("log_id", { ascending: false }).limit(PAGE + 1);
  if (req.isAdmin) {
    if (/^\d{10}$/.test(String(req.query.brgy_id ?? ""))) query = query.eq("brgy_id", String(req.query.brgy_id));
  } else {
    query = query.eq("brgy_id", req.account.brgy_id);
  }
  const category = String(req.query.category ?? "");
  if (category) {
    if (!CATEGORIES.includes(category)) throw httpError(400, "Unknown category.");
    query = query.eq("category", category);
  }
  const search = cleanSearch(req.query.search);
  if (search) {
    query = query.or(`actor_name.ilike.%${search}%,target_name.ilike.%${search}%,action.ilike.%${search}%,details.ilike.%${search}%`);
  }
  const before = Number(req.query.before);
  if (Number.isInteger(before) && before > 0) query = query.lt("log_id", before);

  const rows = check(await query);
  const more = rows.length > PAGE;
  const page = rows.slice(0, PAGE);

  // Owner: show which barangay each line is from
  let names = {};
  if (req.isAdmin && page.length) {
    const ids = [...new Set(page.map((r) => r.brgy_id).filter(Boolean))];
    if (ids.length) {
      const b = check(await supabase.from("barangays").select("brgy_id, brgy_name").in("brgy_id", ids));
      names = Object.fromEntries(b.map((x) => [x.brgy_id, x.brgy_name]));
    }
  }
  res.json({
    keep_days: KEEP_DAYS,
    categories: CATEGORIES,
    more,
    logs: page.map((r) => ({
      id: r.log_id,
      at: r.created_at,
      barangay: names[r.brgy_id] ?? "",
      actor: r.actor_name,
      role: r.actor_role,
      category: r.category,
      action: r.action,
      target_type: r.target_type ?? "",
      target: r.target_name ?? "",
      details: r.details ?? "",
    })),
  });
});

export default router;
