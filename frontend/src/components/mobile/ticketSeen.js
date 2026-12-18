import { dateOf, statusOf } from "@/lib/qaScore";
import { splitLog } from "@/components/LogMessages";

/**
 * "Baru" markers for the mobile tickets, kept in this browser only. Nothing here
 * touches the API: a ticket is new when its latest change is later than the last
 * time it was opened (or, if never opened, than the moment this app was first used,
 * so old tickets do not all light up at once).
 */

const keyOf = (userId) => `qa-mobile-seen:${userId}`;

function read(userId) {
  try {
    const stored = JSON.parse(localStorage.getItem(keyOf(userId)) || "null");
    if (stored?.baseline) return stored;
  } catch {
    // Fall through to a fresh record.
  }
  const fresh = { baseline: new Date().toISOString(), seen: {} };
  write(userId, fresh);
  return fresh;
}

function write(userId, record) {
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify(record));
  } catch {
    // Seen-state is a convenience; losing it only means more "Baru".
  }
}

/** When something happened on this ticket that this role should notice. */
export function changeAtOf(finding, isDev) {
  if (!isDev) {
    // Tester: the developer responded.
    return finding.check_status ? dateOf(finding.check_at) : null;
  }
  // Developer: a new ticket nobody answered, or one QA sent back.
  const key = statusOf(finding).key;
  if (key === "reopened") return dateOf(finding.retest_at);
  if (key === "open") return dateOf(finding.created_at || finding.found_at);
  return null;
}

export function isUnseen(finding, isDev, userId, record) {
  const changed = changeAtOf(finding, isDev);
  if (!changed) return false;
  const { baseline, seen } = record || read(userId);
  const since = new Date(seen[finding.id] || baseline);
  return changed.getTime() > since.getTime();
}

export function markSeen(userId, finding, isDev) {
  const record = read(userId);
  const changed = changeAtOf(finding, isDev);
  const latest = Math.max(Date.now(), changed ? changed.getTime() : 0);
  record.seen[finding.id] = new Date(latest).toISOString();
  write(userId, record);
}

/** Testers only watch tickets they reported; developers watch all of them. */
export function unreadCount(findings, isDev, userId) {
  if (!userId) return 0;
  const record = read(userId);
  return findings.filter(
    (finding) =>
      (isDev || Number(finding.reported_by_id) === Number(userId)) &&
      isUnseen(finding, isDev, userId, record),
  ).length;
}

const CHECK_TEXT = {
  Done: "marked it fixed",
  "In progress": "is working on it",
  Confirm: "asks for confirmation",
};

/** The notification line for a ticket, or null when this role has nothing to notice. */
export function notificationOf(finding, isDev) {
  const at = changeAtOf(finding, isDev);
  if (!at) return null;
  if (!isDev) {
    const who = finding.check_by_name || "Developer";
    return {
      at,
      title: `${who} ${CHECK_TEXT[finding.check_status] || "responded"} · ${finding.bug_ref}`,
      body: finding.check_note || finding.title,
    };
  }
  if (statusOf(finding).key === "reopened")
    return {
      at,
      title: `Finding ${finding.bug_ref} reopened`,
      body:
        splitLog(finding.description)
          .messages.filter((m) => m.heading === "Rejected")
          .pop()?.body ||
        finding.retest_note ||
        finding.title,
    };
  return {
    at,
    title: `New finding ${finding.bug_ref} from ${finding.reported_by_name || "tester"}`,
    body: finding.title,
  };
}

/** Marks every ticket this person is watching as read. */
export function markAllSeen(userId, findings, isDev) {
  const record = read(userId);
  const now = new Date().toISOString();
  findings.forEach((finding) => {
    if (isDev || Number(finding.reported_by_id) === Number(userId))
      record.seen[finding.id] = now;
  });
  write(userId, record);
}

/** Same read as unreadCount, exposed so a list can reuse one record per render. */
export function seenRecord(userId) {
  return read(userId);
}
