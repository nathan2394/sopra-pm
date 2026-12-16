import { dateOf, statusOf } from "@/lib/qaScore";

export function timeAgo(date) {
  if (!date) return "";
  const minutes = Math.max(0, Math.round((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

// One status per ticket, in the testers' words. `chip` is the filter it counts under.
const UI = {
  open: { label: "Open", pill: "bg-red-100 text-red-700", chip: "open" },
  reopened: { label: "Open", pill: "bg-red-100 text-red-700", chip: "open" },
  infix: { label: "In fix", pill: "bg-orange-100 text-orange-700", chip: "infix" },
  ready: { label: "Ready to retest", pill: "bg-amber-100 text-amber-800", chip: "ready" },
  closed: { label: "Closed", pill: "bg-green-100 text-green-700", chip: "closed" },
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
    return `${dev} · fixed ${timeAgo(dateOf(finding.check_at))}`;
  if (key === "infix")
    return `${dev} is working on it · ${timeAgo(dateOf(finding.check_at))}`;
  if (key === "reopened")
    return `Reopened · ${timeAgo(dateOf(finding.retest_at))}`;
  if (key === "closed") {
    const done = dateOf(finding.resolved_at || finding.retest_at);
    return done
      ? `Closed ${done.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`
      : "Closed";
  }
  return `Not picked up yet · ${timeAgo(dateOf(finding.created_at || finding.found_at))}`;
}
