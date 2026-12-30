import { QA_KATEGORI_LABEL } from "@/lib/constants";
import { dateOf } from "@/lib/qaScore";

// Status yang dikirim API eksternal (StatusSql di ExternalQaEndpoints.cs).
const STATUS_TONE = {
  Open: ["bg-red-50 text-red-700", "bg-red-500"],
  Reopened: ["bg-red-50 text-red-700", "bg-red-500"],
  "In fix": ["bg-amber-50 text-amber-700", "bg-amber-500"],
  "Ready to retest": ["bg-blue-50 text-blue-700", "bg-blue-500"],
  Closed: ["bg-emerald-50 text-emerald-700", "bg-emerald-500"],
};

export const STATUSES = Object.keys(STATUS_TONE);

const KATEGORI_TONE = {
  Fatal: "text-red-700",
  Mayor: "text-amber-700",
  Minor: "text-blue-700",
};

export default function StatusBadge({ status }) {
  const [tone, dot] = STATUS_TONE[status] || [
    "bg-slate-100 text-slate-600",
    "bg-slate-400",
  ];
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {status}
    </span>
  );
}

export function KategoriText({ kategori }) {
  if (!kategori) return <span className="text-slate-400">—</span>;
  return (
    <span
      className={`font-medium ${KATEGORI_TONE[kategori] || "text-slate-600"}`}
    >
      {QA_KATEGORI_LABEL[kategori] || kategori}
    </span>
  );
}

export const formatDate = (iso) =>
  dateOf(iso)?.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }) || "—";
