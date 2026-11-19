export const APP_VERSION = "0.1.0";

export default function NexoraLogo({
  compact = false,
  inverse = false,
  className = "",
}) {
  const foreground = inverse ? "text-white" : "text-slate-900";
  const muted = inverse ? "text-blue-100" : "text-slate-500";

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <svg
        viewBox="0 0 48 48"
        className="h-10 w-10 shrink-0"
        role="img"
        aria-label="Nexora Devops"
      >
        <defs>
          <linearGradient id="nexora-mark-gradient" x1="4" y1="4" x2="44" y2="44">
            <stop stopColor="#4BA8FF" />
            <stop offset="0.58" stopColor="#1689F5" />
            <stop offset="1" stopColor="#075EDB" />
          </linearGradient>
        </defs>
        <path
          d="M8 7a5 5 0 0 1 5-5h16.5L43 15.5V36a5 5 0 0 1-5 5H19l-3.5-3.5L8 28.8V7Z"
          fill="url(#nexora-mark-gradient)"
        />
        <path
          d="M17 34.5V13.5h7.3L34 27.2V13.5h6v25h-7l-9.8-13.4v9.4H17Z"
          fill="white"
        />
        <path d="m16 6 26 26V22L26 6H16Z" fill="white" fillOpacity=".14" />
      </svg>

      {!compact && (
        <div className="min-w-0">
          <div
            className={`whitespace-nowrap font-[Arial] text-[20px] font-black leading-none tracking-[-0.045em] ${foreground}`}
          >
            Nexora<span className={inverse ? "text-blue-100" : "text-blue-600"}>Devops</span>
          </div>
          <div
            className={`mt-1.5 whitespace-nowrap font-[Arial] text-[9px] font-semibold uppercase tracking-[0.2em] ${muted}`}
          >
            Build · Ship · Evolve
          </div>
          <div className={`mt-2 font-[Arial] text-[12px] font-medium ${muted}`}>
            Version {APP_VERSION}
          </div>
        </div>
      )}
    </div>
  );
}
