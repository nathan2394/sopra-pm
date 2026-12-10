import {
  QA_KATEGORI,
  QA_KATEGORI_PENGALI,
  QA_OPEN_RETEST,
} from "@/lib/constants";
import { find } from "lodash";

/**
 * Scoring for the Manajemen Temuan log, kept out of the page so it can be
 * exercised on its own.
 *
 * A finding costs the log its Kategori's Pengali for as long as it sits in an
 * open retest state (NOK or Blm Retest). Clearing it to OK, Confirm or Diluar
 * Lingkup gives those points back, and Usulan / Data never cost anything.
 *
 *   Total Nilai Log = sum over categories of (open count x pengali)
 *   Nilai Akhir     = 100 - Total Nilai Log
 *
 * Nilai Akhir is deliberately allowed to go negative: a log with many Fatal
 * findings is worse than one, and capping it at zero would hide that.
 */

/** One row per category, in the order the log presents them. */
export function buildRekap(findings) {
  return QA_KATEGORI.map((kategori, index) => {
    const rows = findings.filter((finding) => finding.kategori === kategori);
    const count = (statuses) =>
      rows.filter((finding) => statuses.includes(finding.retest_status)).length;
    const open = count(QA_OPEN_RETEST);
    const pengali = QA_KATEGORI_PENGALI[kategori];
    return {
      no: index + 1,
      kategori,
      ok: count(["OK"]),
      nok: count(["NOK"]),
      blm: count(["Blm Retest"]),
      conf: count(["Confirm", "Diluar Lingkup"]),
      total: rows.length,
      totalNilai: rows.length * pengali,
      open,
      pengali,
      nilai: open * pengali,
    };
  });
}

/** Column totals for the rekap tables, including the score the log is sitting on. */
export function sumRekap(rekap) {
  const sum = (key) => rekap.reduce((total, row) => total + row[key], 0);
  return {
    ok: sum("ok"),
    nok: sum("nok"),
    blm: sum("blm"),
    conf: sum("conf"),
    total: sum("total"),
    totalNilai: sum("totalNilai"),
    nilai: sum("nilai"),
  };
}

export const nilaiAkhirOf = (totalNilai) => 100 - totalNilai;

/** Red once the log is in deficit, amber below a pass, otherwise green. */
export function nilaiAkhirTone(nilaiAkhir) {
  if (nilaiAkhir >= 90) return "text-green-700";
  if (nilaiAkhir >= 75) return "text-amber-700";
  return "text-red-700";
}

/**
 * Backend timestamps come from SYSUTCDATETIME(), but RowHelpers.Iso writes them
 * with no zone. An unzoned date-time is parsed as *local* time, so the string has
 * to be marked UTC first — otherwise a reader in WIB is shown a time seven hours
 * early. Rendered on two lines, date then clock, as the log design has it.
 */
export function formatStamp(iso) {
  if (!iso) return "—";
  const marked = /[Zz]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const date = new Date(marked);
  if (Number.isNaN(date.getTime())) return "—";
  const pad = (value) => String(value).padStart(2, "0");
  const month = date.toLocaleDateString("en-US", { month: "short" });
  return `${pad(date.getDate())} / ${month} / ${date.getFullYear()}\n${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export const dateOf = (iso) => asDate(iso);

function asDate(iso) {
  if (!iso) return null;
  const marked = /[Zz]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
  const date = new Date(marked);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** The most recent of found / retest / check, as a Date (or null). */
export function lastActivityOf(finding) {
  const stamps = [finding.found_at, finding.retest_at, finding.check_at]
    .map(asDate)
    .filter(Boolean);
  return stamps.length
    ? new Date(Math.max(...stamps.map((d) => d.getTime())))
    : null;
}

/** dd/mm/yyyy HH:MM for the compact "Terakhir" cell. */
export function formatShort(date) {
  if (!date) return "—";
  const pad = (value) => String(value).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

/** Retest outcomes that take a finding off the score. */
const CLOSED_RETEST = ["OK", "Confirm", "Diluar Lingkup"];

/**
 * Whose turn a finding is, derived from the existing retest / check fields.
 * Returns { key, label, tone } or null when nothing is waiting on anyone.
 */
export function turnOf(finding) {
  if (CLOSED_RETEST.includes(finding.retest_status)) return null;
  const retestAt = asDate(finding.retest_at);
  const checkAt = asDate(finding.check_at);
  if (
    finding.retest_status === "NOK" &&
    finding.check_status &&
    retestAt &&
    (!checkAt || retestAt.getTime() >= checkAt.getTime())
  ) {
    return { key: "reopened", label: "Reopened", tone: "red" };
  }
  if (finding.check_status === "Done") {
    return { key: "retest", label: "Menunggu Retest QA", tone: "amber" };
  }
  if (finding.check_status === "In progress") {
    return { key: "dev-working", label: "Dev mengerjakan", tone: "orange" };
  }
  return { key: "dev", label: "Menunggu Dev", tone: "blue" };
}

/** Counts per turn key, for the dashboard. */
export function turnCounts(findings) {
  const counts = {};
  findings.forEach((finding) => {
    const turn = turnOf(finding);
    if (turn) counts[turn.key] = (counts[turn.key] || 0) + 1;
  });
  return counts;
}

/** Last `weeks` calendar weeks (Monday start): findings opened vs cleared. */
export function weeklyTrend(findings, weeks = 8, now = new Date()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // this Monday
  const buckets = Array.from({ length: weeks }, (_, index) => {
    const from = new Date(start);
    from.setDate(from.getDate() - 7 * (weeks - 1 - index));
    const to = new Date(from);
    to.setDate(to.getDate() + 7);
    return {
      from,
      to,
      label: `${String(from.getDate()).padStart(2, "0")}/${String(from.getMonth() + 1).padStart(2, "0")}`,
      dibuka: 0,
      selesai: 0,
    };
  });
  const put = (date, key) => {
    if (!date) return;
    const bucket = buckets.find((b) => date >= b.from && date < b.to);
    if (bucket) bucket[key] += 1;
  };
  findings.forEach((finding) => {
    put(asDate(finding.found_at), "dibuka");
    if (CLOSED_RETEST.includes(finding.retest_status))
      put(asDate(finding.retest_at), "selesai");
  });
  return buckets.map(({ label, dibuka, selesai }) => ({
    label,
    dibuka,
    selesai,
  }));
}

/** Age buckets of findings still costing points (NOK / Blm Retest). */
export function agingBuckets(findings, now = new Date()) {
  const result = [
    { key: "0-3", label: "0–3 hari", count: 0 },
    { key: "4-7", label: "4–7 hari", count: 0 },
    { key: "8+", label: "> 7 hari", count: 0 },
  ];
  findings.forEach((finding) => {
    if (!QA_OPEN_RETEST.includes(finding.retest_status)) return;
    const found = asDate(finding.found_at);
    if (!found) return;
    const days = Math.floor((now.getTime() - found.getTime()) / 86400000);
    result[days <= 3 ? 0 : days <= 7 ? 1 : 2].count += 1;
  });
  return result;
}

export const ageDaysOf = (finding, now = new Date()) => {
  const found = asDate(finding.found_at);
  return found
    ? Math.floor((now.getTime() - found.getTime()) / 86400000)
    : null;
};

const STATUS_RULES = {
  open: { key: "open", label: "Open", tone: "red" },
  infix: { key: "infix", label: "In fix", tone: "amber" },
  ready: { key: "ready", label: "Ready to retest", tone: "orange" },
  closed: { key: "closed", label: "Closed", tone: "green" },
  reopened: { key: "reopened", label: "Reopened", tone: "red" },
};

export function statusOf(finding) {
  const retest = finding.retest_status;
  const check = finding.check_status;

  if (retest === "OK" || retest === "Diluar Lingkup")
    return STATUS_RULES.closed;

  const retestAt = asDate(finding.retest_at);
  const checkAt = asDate(finding.check_at);

  if (
    retest === "NOK" &&
    check &&
    retestAt &&
    (!checkAt || retestAt.getTime() >= checkAt.getTime())
  )
    return STATUS_RULES.reopened;
  if (check === "Done") return STATUS_RULES.ready;
  if (check === "In progress" || check === "Confirm") return STATUS_RULES.infix;
  return STATUS_RULES.open;
}

export function buildTimeline(finding) {
  const events = [];
  const created = asDate(finding.created_at || finding.found_at);
  if (created)
    events.push({
      key: "created",
      label: `Temuan dibuat · ${finding.kategori}`,
      at: created,
      by: finding.reported_by_name,
      tone: "blue",
    });

  const checkAt = asDate(finding.check_at);
  if (finding.check_status && checkAt)
    events.push({
      key: "check",
      label: `Developer: ${finding.check_status}`,
      at: checkAt,
      by: finding.check_by_name,
      note: finding.check_note,
      tone: finding.check_status === "Done" ? "green" : "orange",
    });

  const retestAt = asDate(finding.retest_at);
  if (
    retestAt &&
    finding.retest_status &&
    finding.retest_status !== "Blm Retest"
  ) {
    const reopened = statusOf(finding).key === "reopened";
    events.push({
      key: "retest",
      label: `Retest ${finding.retest_status}${reopened ? " — reopened" : ""}`,
      at: retestAt,
      by: finding.retest_by_name,
      note: finding.retest_note,
      tone:
        finding.retest_status === "OK"
          ? "green"
          : finding.retest_status === "NOK"
            ? "red"
            : "blue",
    });
  }
  return events.sort((a, b) => b.at.getTime() - a.at.getTime());
}

export function summarizeProject(findings) {
  const total = findings.length;
  const openRows = findings.filter(
    (finding) => statusOf(finding).key !== "closed",
  );

  const byKategori = {};
  openRows.forEach((finding) => {
    byKategori[finding.kategori] = (byKategori[finding.kategori] || 0) + 1;
  });

  const { nilai } = sumRekap(buildRekap(findings));
  return {
    total,
    closed: total - openRows.length,
    open: openRows.length,
    reopened: openRows.filter((f) => statusOf(f).key === "reopened").length,
    ready: openRows.filter((f) => statusOf(f).key === "ready").length,
    byKategori,
    nilai,
    score: total ? nilaiAkhirOf(nilai) : null,
  };
}
