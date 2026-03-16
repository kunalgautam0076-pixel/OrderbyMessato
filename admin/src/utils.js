/* ─────────────────────────────────────────────────────
   utils.js  –  Shared formatting helpers
───────────────────────────────────────────────────── */

/* ₹ with Indian comma formatting */
export const fmt = (n) =>
  Number(n || 0).toLocaleString("en-IN");

/* Compact: 1.2L, 45K, ₹420 */
export const fmtK = (n) => {
  n = Number(n || 0);
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000)   return `₹${(n / 1000).toFixed(1)}K`;
  return `₹${n}`;
};

/* Format date string to readable */
export const fmtDate = (dateStr) => {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
  });
};

/* Format datetime to date + time */
export const fmtDateTime = (dateStr) => {
  if (!dateStr) return { date: "—", time: "—" };
  const d = new Date(dateStr);
  return {
    date: d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
    time: d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
  };
};

/* Format graph date from DB (YYYY-MM-DD → "14 Mar") */
export const fmtGraphDate = (dateStr) => {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleDateString("en-IN", {
    day: "2-digit", month: "short",
  });
};

/* Generate reference ID */
export const genRef = (prefix = "TXN") =>
  `${prefix}-${Date.now().toString().slice(-8)}`;
