import { SealCheck } from "@phosphor-icons/react";

/**
 * Cincin skor 0–100 untuk kartu biru di beranda mobile. Warna busur memakai
 * ambang yang sama dengan gauge di web: >= 90 hijau, >= 75 kuning, selain itu merah.
 */
export default function ScoreRing({ value }) {
  const has = value !== null && value !== undefined;
  const pct = has ? Math.max(0, Math.min(100, value)) : 0;
  const color = pct >= 90 ? "#5eead4" : pct >= 75 ? "#fcd34d" : "#fca5a5";

  return (
    <div
      className="relative h-[104px] w-[104px] shrink-0"
      role="img"
      aria-label={has ? `Score ${pct} of 100` : "No score yet"}
      data-testid="mobile-score-ring"
    >
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle
          cx="50"
          cy="50"
          r="44"
          fill="none"
          stroke="rgba(255,255,255,0.25)"
          strokeWidth="8"
        />
        {has && pct > 0 && (
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke={color}
            strokeWidth="8"
            strokeLinecap="round"
            pathLength="100"
            strokeDasharray={`${pct} 100`}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <span className="text-3xl font-bold leading-none">
          {has ? pct : "—"}
        </span>
        <span className="mt-1 text-[10px] font-semibold tracking-widest opacity-80">
          SCORE
        </span>
        {has && pct === 100 && (
          <SealCheck size={14} weight="fill" className="mt-0.5 text-cyan-200" />
        )}
      </div>
    </div>
  );
}
