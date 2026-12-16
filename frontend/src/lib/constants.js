export const PRIORITY_COLORS = {
  P1: { bg: "#FEE2E2", text: "#991B1B", dot: "#DC2626", label: "Critical" },
  P2: { bg: "#FEF3C7", text: "#92400E", dot: "#D97706", label: "High" },
  P3: { bg: "#DBEAFE", text: "#1E40AF", dot: "#2563EB", label: "Medium" },
  P4: { bg: "#E5E7EB", text: "#374151", dot: "#6B7280", label: "Low" },
};

export const SYSTEM_COLORS = {
  WMS: { bg: "#E0F2FE", text: "#0369A1" },
  Ecommerce: { bg: "#FEF08A", text: "#854D0E" },
  HRIS: { bg: "#D1FAE5", text: "#047857" },
  BIMA: { bg: "#FCE7F3", text: "#BE185D" },
  Nexora: { bg: "#E0E7FF", text: "#4338CA" },
  Internal: { bg: "#F3F4F6", text: "#374151" },
  Security: { bg: "#FEE2E2", text: "#B91C1C" },
};

export const STATUS_COLORS = {
  Backlog: { bg: "#F1F5F9", text: "#475569", dot: "#64748B" },
  "In Progress": { bg: "#DBEAFE", text: "#1E40AF", dot: "#0033CC" },
  Pending: { bg: "#FFEDD5", text: "#9A3412", dot: "#EA580C" },
  "In Review": { bg: "#EDE9FE", text: "#5B21B6", dot: "#7C3AED" },
  Done: { bg: "#D1FAE5", text: "#065F46", dot: "#059669" },
};

export const SYSTEMS = [
  "WMS",
  "Ecommerce",
  "HRIS",
  "BIMA",
  "Nexora",
  "Internal",
  "Security",
];

export const PRIORITIES = ["P1", "P2", "P3", "P4"];
export const STATUSES = [
  "Backlog",
  "In Progress",
  "Pending",
  "In Review",
  "Done",
];
// Tasks (the pieces of work under a backlog item) are either done or not;
// the five statuses above belong to backlog items only.
export const TASK_STATUSES = ["Incomplete", "Complete"];
export const TASK_STATUS_COLORS = {
  Incomplete: { bg: "#DBEAFE", text: "#1E40AF", dot: "#0033CC" },
  Complete: { bg: "#D1FAE5", text: "#065F46", dot: "#059669" },
};
/**
 * Rows written before tasks had their own statuses may still say "Done",
 * "Completed" or any casing of those — the live table currently holds
 * "Completed" and "In Progress". Match the done-ish spellings loosely so a
 * finished task is never miscounted as outstanding.
 */
const DONE_SPELLINGS = new Set([
  "complete",
  "completed",
  "done",
  "closed",
  "selesai",
]);
export const taskStatus = (s) =>
  DONE_SPELLINGS.has(
    String(s || "")
      .trim()
      .toLowerCase(),
  )
    ? "Complete"
    : "Incomplete";
export const ROLES = [
  "Super Admin",
  "Backend Dev",
  "QA",
  "Product Manager",
  "AI Engineer",
  "UI/UX",
];
export const QA_ENVIRONMENTS = ["SIT", "Testing", "Production"];
/** Bot yang dipakai pelapor eksternal. */
export const TELEGRAM_BOT_URL = "https://t.me/QABugDeskBot";
/** Display name only: the stored environment value stays "Testing". */
export const envLabel = (env) => (env === "Testing" ? "UAT" : env);
/**
 * Manajemen Temuan categories, in the order the Tambah Temuan form offers them.
 * PENGALI is the weight a finding still sitting at NOK / Blm Retest takes off the
 * log score (Nilai Akhir = 100 - sum of open findings x pengali). The API resolves
 * the multiplier again on write, so this copy only drives the "x10" the pill prints.
 * Usulan and Data are logged but never scored, hence x0.
 */
export const QA_KATEGORI = [
  "Kosmetik",
  "Minor",
  "Mayor",
  "Fatal",
  "Usulan",
  "Data",
];
// Label tampilan (Inggris); nilai di data tetap bahasa Indonesia.
export const QA_KATEGORI_LABEL = {
  Kosmetik: "Cosmetic",
  Minor: "Minor",
  Mayor: "Major",
  Fatal: "Fatal",
  Usulan: "Suggestion",
  Data: "Data",
};
export const QA_KATEGORI_PENGALI = {
  Kosmetik: 1,
  Minor: 2,
  Mayor: 10,
  Fatal: 30,
  Usulan: 0,
  Data: 0,
};
/**
 * Badge palettes from the Manajemen Temuan design. Kategori, Status Retest and
 * Status Check all draw from this one set, so a colour means the same thing in
 * every column of the log.
 */
export const QA_TONE = {
  green: "border-green-200 bg-green-100 text-green-700",
  amber: "border-amber-200 bg-amber-100 text-amber-700",
  gray: "border-gray-200 bg-gray-100 text-gray-700",
  red: "border-red-200 bg-red-100 text-red-700",
  blue: "border-blue-200 bg-blue-50 text-blue-700",
  orange: "border-orange-200 bg-orange-100 text-orange-700",
  outline: "border-gray-300 bg-white text-gray-700",
};
export const QA_KATEGORI_TONE = {
  Kosmetik: "gray",
  Minor: "blue",
  Mayor: "amber",
  Fatal: "red",
  Usulan: "outline",
  Data: "outline",
};
/** Tester half of the log. Blm Retest is the state a new temuan starts in. */
export const QA_RETEST_STATUSES = [
  "OK",
  "NOK",
  "Blm Retest",
  "Confirm",
  "Diluar Lingkup",
];
export const QA_RETEST_TONE = {
  OK: "green",
  NOK: "red",
  "Blm Retest": "gray",
  Confirm: "blue",
  "Diluar Lingkup": "outline",
};
/** Developer half. No value at all means nobody has answered the temuan yet. */
export const QA_CHECK_STATUSES = ["Done", "In progress", "Confirm"];
export const QA_CHECK_TONE = {
  Done: "green",
  "In progress": "orange",
  Confirm: "blue",
};
/** A finding still in one of these costs its Kategori's Pengali off the score. */
export const QA_OPEN_RETEST = ["NOK", "Blm Retest"];
/**
 * Severity the API stores alongside a Kategori. Kept here so the form can show the
 * same mapping the backend applies, and so severity-based metrics stay meaningful.
 */
export const QA_KATEGORI_SEVERITY = {
  Kosmetik: "Low",
  Minor: "Medium",
  Mayor: "High",
  Fatal: "Critical",
  Usulan: "Low",
  Data: "Low",
};
// Aturan role QA, sama dengan backend (Auth/ProjectAccess.cs).
export const SUPER_ADMIN = "Super Admin";
export const QA_DEVELOPER_ROLES = [
  "Backend Dev",
  "AI Engineer",
  "Product Manager",
];
export const QA_TESTER_ROLES = ["QA", "UI/UX"];
export const qaCanDev = (role) =>
  role === SUPER_ADMIN || QA_DEVELOPER_ROLES.includes(role);
export const qaCanTest = (role) =>
  role === SUPER_ADMIN ||
  role === "Product Manager" ||
  QA_TESTER_ROLES.includes(role);
// Product Manager setara Super Admin.
export const qaCanRetest = (role) => role === "QA";
export const isAdminRole = (role) =>
  role === SUPER_ADMIN || role === "Product Manager";

export const QA_SEVERITIES = ["Critical", "High", "Medium", "Low"];
export const QA_STATUSES = [
  "Open",
  "In Progress",
  "Ready for Retest",
  "Resolved",
  "Closed",
  "Reopened",
];
export const SPRINT_STATUSES = ["Planned", "Active", "Completed"];
export const PROJECT_STATUSES = ["Active", "Paused", "Completed", "Archived"];
export const PROJECT_COLORS = [
  "#0033CC",
  "#4338CA",
  "#7C3AED",
  "#0369A1",
  "#047857",
  "#B91C1C",
  "#D97706",
  "#BE185D",
  "#854D0E",
  "#0F766E",
  "#374151",
];
