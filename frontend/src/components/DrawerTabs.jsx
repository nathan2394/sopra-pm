import { ChatCircle, ClipboardText } from "@phosphor-icons/react";

/**
 * Detail / Messages switch. On wide screens it hangs off the left edge of the
 * drawer (the drawer is `fixed`, so the tabs can sit outside the panel); on a
 * phone there is no room beside the drawer, so it becomes a row under the header.
 * inline: selalu baris di bawah header (halaman HP, bukan drawer).
 */
export default function DrawerTabs({ tab, onChange, count, inline = false }) {
  const items = [
    { key: "detail", label: "Detail", Icon: ClipboardText },
    { key: "messages", label: "Messages", Icon: ChatCircle },
  ];
  const badge = (key) => (key === "messages" && count > 0 ? ` • ${count}` : "");
  const dot = (key) =>
    key === "messages" && count > 0 ? (
      <span className="h-2 w-2 rounded-full bg-orange-500" />
    ) : null;
  return (
    <>
      {/* Penanda setinggi 0 tepat di bawah header: tab ikut turun bila header lebih tinggi. */}
      <div className={inline ? "hidden" : "relative hidden h-0 sm:block"}>
        {/* Tab aktif menempel ke panel tanpa garis kanan sehingga menyatu; tab lain lebih gelap, seolah di belakang panel. */}
        <div
          role="tablist"
          className="absolute right-full top-3 flex flex-col items-end gap-1"
        >
          {items.map(({ key, label, Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => onChange(key)}
              data-testid={`qa-tab-${key}`}
              className={`flex flex-col items-center gap-2 rounded-l-xl border-y border-l px-2.5 py-3 text-xs font-semibold transition-colors ${
                tab === key
                  ? "relative z-10 -mr-px border-slate-200 border-l-4 border-l-blue-600 bg-white text-slate-900 shadow-[-4px_2px_8px_-2px_rgba(15,23,42,0.18)]"
                  : "border-slate-300 bg-slate-200 text-slate-600 shadow-[inset_-6px_0_6px_-6px_rgba(15,23,42,0.3)] hover:bg-slate-100 hover:text-slate-800"
              }`}
            >
              <span className="relative">
                <Icon size={16} />
                {dot(key) && (
                  <span className="absolute -right-1 -top-1">{dot(key)}</span>
                )}
              </span>
              <span className="[writing-mode:vertical-rl] rotate-180">
                {label}
                {badge(key)}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div
        role="tablist"
        className={`flex gap-1 border-b border-slate-200 px-4 ${
          inline ? "bg-white" : "sm:hidden"
        }`}
      >
        {items.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => onChange(key)}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold ${
              tab === key
                ? "border-blue-600 text-slate-900"
                : "border-transparent text-slate-500"
            }`}
          >
            {label}
            {badge(key)}
            {dot(key)}
          </button>
        ))}
      </div>
    </>
  );
}
