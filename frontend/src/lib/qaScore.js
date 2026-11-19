import {
  QA_KATEGORI,
  QA_KATEGORI_PENGALI,
  QA_OPEN_RETEST,
} from "@/lib/constants";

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
  if (nilaiAkhir < 0) return "text-red-700";
  if (nilaiAkhir < 70) return "text-amber-700";
  return "text-green-700";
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
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}\n${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
