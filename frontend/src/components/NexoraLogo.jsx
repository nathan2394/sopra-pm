import logoUrl from "@/assets/nexora-logo.svg";

export const APP_VERSION = "0.1.0";

// Potongan dari satu file logo (viewBox asli 0 0 2017 773).
const CROP = {
  icon: "0 80 485 415", // ikon D saja
  wordmark: "0 70 2017 480", // ikon + NEXORA DEVOPS, tanpa tagline
};

function LogoPart({ part, className, inverse }) {
  const [, , w, h] = CROP[part].split(" ").map(Number);
  return (
    <svg
      viewBox={CROP[part]}
      className={className}
      style={{ aspectRatio: `${w} / ${h}` }}
      role="img"
      aria-label="Nexora Devops"
    >
      <image
        href={logoUrl}
        width="2017"
        height="773"
        // Di panel biru (login), logo dibuat putih supaya terbaca.
        style={inverse ? { filter: "brightness(0) invert(1)" } : undefined}
      />
    </svg>
  );
}

export default function NexoraLogo({
  compact = false,
  inverse = false,
  version = true,
  className = "",
}) {
  const muted = inverse ? "text-blue-100" : "text-slate-500";

  if (compact)
    return (
      <div className={`flex items-center ${className}`}>
        <LogoPart part="icon" inverse={inverse} className="h-9 shrink-0" />
      </div>
    );

  return (
    <div className={`min-w-0 ${className}`}>
      <LogoPart part="wordmark" inverse={inverse} className="h-10" />
      <div
        className={`mt-1.5 whitespace-nowrap text-[9px] font-semibold uppercase tracking-[0.2em] ${muted}`}
      >
        Build · Deploy · Monitor
      </div>
      {version && (
        <div className={`mt-1 text-[12px] font-medium ${muted}`}>
          Version {APP_VERSION}
        </div>
      )}
    </div>
  );
}
