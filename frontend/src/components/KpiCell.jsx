/**
 * Satu kolom di strip KPI: label + ikon, angka besar, keterangan.
 * Dipakai di /quality, /quality/:id, dan /external.
 */
export default function KpiCell({
  label,
  icon,
  iconClass = "bg-slate-100 text-slate-600",
  value,
  valueClass = "text-slate-900",
  suffix,
  aside,
  hint,
  className = "",
}) {
  return (
    <div className={`min-w-0 px-5 py-1 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[13px] font-medium text-slate-600">
          {label}
        </span>
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${iconClass}`}
        >
          {icon}
        </span>
      </div>
      <div className="mt-1 flex items-end justify-between gap-3">
        <div className="flex items-baseline gap-1">
          <span
            className={`text-[28px] font-semibold leading-9 tabular-nums ${valueClass}`}
          >
            {value}
          </span>
          {suffix && (
            <span className="text-sm tabular-nums text-slate-400">{suffix}</span>
          )}
        </div>
        {aside && <div className="mb-2.5">{aside}</div>}
      </div>
      {hint && (
        <div className="mt-1 truncate text-xs text-slate-500">{hint}</div>
      )}
    </div>
  );
}
