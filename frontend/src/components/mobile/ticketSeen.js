import { dateOf, statusOf } from "@/lib/qaScore";
import { lastReplyAt, splitLog } from "@/components/LogMessages";

/**
 * "Baru" markers for QA tickets, kept in this browser only. Used by the mobile app
 * and the desktop bell. Nothing here touches the API: a ticket is new when its
 * latest change is later than the last time it was opened (or, if never opened,
 * than the moment this app was first used, so old tickets do not all light up).
 */

const keyOf = (userId) => `qa-mobile-seen:${userId}`;

/** Fired after a ticket is marked read, so other views (the bell) can recount. */
export const SEEN_EVENT = "qa-seen-changed";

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

const isExternal = (finding) => finding.reported_by_role === "Eksternal";

/** Latest reply from the external reporter, or null. */
const replyOf = (finding) =>
  isExternal(finding) ? lastReplyAt(finding.description) : null;

/** When a team member last did something this role should notice. */
function teamChangeAt(finding, isDev) {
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

/**
 * When something happened on this ticket that this role should notice.
 * withReply=false leaves out reporter replies (the desktop bell; replies go to chat).
 */
export function changeAtOf(finding, isDev, withReply = true) {
  const team = teamChangeAt(finding, isDev);
  const reply = withReply ? replyOf(finding)?.at || null : null;
  if (!team) return reply;
  if (!reply) return team;
  return reply > team ? reply : team;
}

/** Developers watch every ticket; testers their own plus external reports. */
export function watches(finding, isDev, userId) {
  return (
    isDev ||
    isExternal(finding) ||
    Number(finding.reported_by_id) === Number(userId)
  );
}

export function isUnseen(finding, isDev, userId, record, withReply = true) {
  const changed = changeAtOf(finding, isDev, withReply);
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
  window.dispatchEvent(new Event(SEEN_EVENT));
}

export function unreadCount(findings, isDev, userId, withReply = true) {
  if (!userId) return 0;
  const record = read(userId);
  return findings.filter(
    (finding) =>
      watches(finding, isDev, userId) &&
      isUnseen(finding, isDev, userId, record, withReply),
  ).length;
}

/** True when the reporter's reply is what is new on this ticket. */
export function hasNewReply(finding, isDev, userId, record) {
  const reply = replyOf(finding);
  if (!reply || !isUnseen(finding, isDev, userId, record)) return false;
  return changeAtOf(finding, isDev)?.getTime() === reply.at.getTime();
}

const CHECK_TEXT = {
  Done: "marked it fixed",
  "In progress": "is working on it",
  Confirm: "asks for confirmation",
};

/** The notification line for a ticket, or null when this role has nothing to notice. */
export function notificationOf(finding, isDev, withReply = true) {
  const at = changeAtOf(finding, isDev, withReply);
  if (!at) return null;
  const reply = withReply ? replyOf(finding) : null;
  if (reply && reply.at.getTime() === at.getTime())
    return {
      at,
      title: `Reporter replied · ${finding.bug_ref}`,
      body: reply.body || finding.title,
    };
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
    if (watches(finding, isDev, userId)) record.seen[finding.id] = now;
  });
  write(userId, record);
  window.dispatchEvent(new Event(SEEN_EVENT));
}

/** Same read as unreadCount, exposed so a list can reuse one record per render. */
export function seenRecord(userId) {
  return read(userId);
}
