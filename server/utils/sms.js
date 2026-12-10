// Emergency SMS through TextBee (https://textbee.dev). Your own Android phone sends the messages.
// Needs TEXTBEE_API_KEY in the server environment. Optional: SMS_MAX_PER_ALERT (default 40, the free plan allows 50 a day).
// Nothing here throws: if the SMS fails, the alert is still posted and shown in the app.

const SEND_URL = "https://api.textbee.dev/api/v1/gateway/send-sms";

export const smsConfigured = () => Boolean(process.env.TEXTBEE_API_KEY);
export const maxPerAlert = () => Math.max(1, Number(process.env.SMS_MAX_PER_ALERT) || 40);

// 09171234567, 9171234567, 639171234567 and +639171234567 all become +639171234567. Anything else is skipped.
export function toPhNumber(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (/^09\d{9}$/.test(digits)) return "+63" + digits.slice(1);
  if (/^9\d{9}$/.test(digits)) return "+63" + digits;
  if (/^639\d{9}$/.test(digits)) return "+" + digits;
  return null;
}

// One short text (160 characters or less so it stays a single SMS)
export function emergencyText(barangayName, title) {
  const head = `${String(barangayName).trim()} EMERGENCY: `;
  const tail = " Open kaBRGY for details.";
  const room = 160 - head.length - tail.length - 1;
  let t = String(title).replace(/\s+/g, " ").trim();
  if (t.length > room) t = t.slice(0, Math.max(0, room - 1)).trimEnd() + "…";
  return `${head}${t}.${tail}`;
}

export async function sendSms(recipients, message) {
  if (!smsConfigured()) return { ok: false, reason: "not_configured" };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(SEND_URL, {
      method: "POST",
      headers: { "x-api-key": process.env.TEXTBEE_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ recipients, message }),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      console.error("SMS: TextBee answered", r.status);
      return { ok: false, reason: r.status === 429 ? "limit" : "rejected" };
    }
    return { ok: true };
  } catch (e) {
    console.error("SMS: couldn't reach TextBee:", e.name === "AbortError" ? "timed out" : e.message);
    return { ok: false, reason: "unreachable" };
  } finally {
    clearTimeout(timer);
  }
}

// Sends the emergency text to the verified residents of one barangay. Returns a short result for staff. Never throws.
export async function smsEmergency(supabase, brgyId, title) {
  try {
    const b = await supabase.from("barangays").select("brgy_name, sms_alerts").eq("brgy_id", brgyId).maybeSingle();
    if (b.error || !b.data?.sms_alerts) return { status: "off" }; // switch is off (or column not added yet)
    if (!smsConfigured()) return { status: "failed", reason: "not_configured", sent: 0, total: 0 };

    const r = await supabase
      .from("accounts")
      .select("contact_number")
      .eq("brgy_id", brgyId)
      .eq("role_id", 1)
      .eq("verification_status", "Verified")
      .is("deactivated_at", null)
      .is("deleted_at", null);
    if (r.error) throw new Error(r.error.message);

    const numbers = [...new Set((r.data ?? []).map((x) => toPhNumber(x.contact_number)).filter(Boolean))];
    if (!numbers.length) return { status: "none", sent: 0, total: 0 };

    const cap = maxPerAlert();
    const chosen = numbers.slice(0, cap);
    const res = await sendSms(chosen, emergencyText(b.data.brgy_name, title));
    if (!res.ok) return { status: "failed", reason: res.reason, sent: 0, total: numbers.length };
    return { status: "sent", sent: chosen.length, total: numbers.length };
  } catch (e) {
    console.error("SMS:", e.message);
    return { status: "failed", reason: "error", sent: 0, total: 0 };
  }
}
