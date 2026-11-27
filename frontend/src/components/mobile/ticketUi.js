import { dateOf, statusOf } from "@/lib/qaScore";

export function timeAgo(date) {
  if (!date) return "";
  const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return "baru saja";
  if (minutes < 60) return `${minutes} mnt lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  return `${Math.floor(hours / 24)} hari lalu`;
}

// One status per ticket, in the testers' words. `chip` is the filter it counts under.
const UI = {
  open: { label: "Open", pill: "bg-red-100 text-red-700", chip: "open" },
  reopened: { label: "Open", pill: "bg-red-100 text-red-700", chip: "open" },
  infix: { label: "Diperbaiki", pill: "bg-orange-100 text-orange-700", chip: "infix" },
  ready: { label: "Ready to retest", pill: "bg-amber-100 text-amber-800", chip: "ready" },
  closed: { label: "Selesai", pill: "bg-green-100 text-green-700", chip: "closed" },
};

export function ticketStatus(finding) {
  const key = statusOf(finding).key;
  return { key, ...UI[key] };
}

/** The grey line under a ticket: what happened last. */
export function ticketNote(finding) {
  const key = statusOf(finding).key;
  const dev = finding.check_by_name || "Developer";
  if (key === "ready")
    return `${dev} · diperbaiki ${timeAgo(dateOf(finding.check_at))}`;
  if (key === "infix")
    return `${dev} sedang mengerjakan · ${timeAgo(dateOf(finding.check_at))}`;
  if (key === "reopened")
    return `Dibuka kembali · ${timeAgo(dateOf(finding.retest_at))}`;
  if (key === "closed") {
    const done = dateOf(finding.resolved_at || finding.retest_at);
    return done
      ? `Selesai ${done.toLocaleDateString("id-ID", { day: "numeric", month: "short" })}`
      : "Selesai";
  }
  return `Belum diambil developer · ${timeAgo(dateOf(finding.created_at || finding.found_at))}`;
}
