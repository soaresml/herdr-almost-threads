// Chat mode: numbers as the composer's usage chips and card show them (shares, token counts,
// times). No imports, so `node tests/chat.test.mjs` can load it.

/** The colour a share calls for: "" up to 69%, "warn" from 70%, "bad" from 90%. */
export function level(pct) {
  if (!Number.isFinite(pct)) return "";
  return pct >= 90 ? "bad" : pct >= 70 ? "warn" : "";
}

/** 197000 -> "197K", 1000000 -> "1M", 1250000 -> "1.3M", 840 -> "840". */
export function tokens(n) {
  if (!Number.isFinite(n)) return "";
  if (n >= 999500) { const m = n / 1e6; return `${m >= 10 || Math.abs(m - Math.round(m)) < 0.05 ? Math.round(m) : m.toFixed(1)}M`; }
  if (n >= 1000) return `${Math.round(n / 1000)}K`;
  return String(Math.round(n));
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const two = (n) => String(n).padStart(2, "0");
/** "19:30" in local time, with the weekday first ("Thu 09:00") when asked. */
export function clock(ms, weekday = false) {
  const d = new Date(ms);
  return `${weekday ? DAYS[d.getDay()] + " " : ""}${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** How long until a time: "in 4 h 2 min", "in 18 min", "in under a minute"; null once past. */
export function countdown(ms, now = Date.now()) {
  const left = ms - now;
  if (!Number.isFinite(left) || left <= 0) return null;
  const mins = Math.ceil(left / 60000);
  if (left < 60000) return "in under a minute";
  const h = Math.floor(mins / 60), m = mins % 60;
  if (h >= 24) { const d = Math.floor(h / 24), hh = h % 24; return `in ${d} d${hh ? ` ${hh} h` : ""}`; }
  return h ? `in ${h} h${m ? ` ${m} min` : ""}` : `in ${m} min`;
}
