import { useState } from "react";

// Blok yang ditambahkan server di akhir Finding log (ExternalQaEndpoints.LogNote).
const LOG_BLOCK =
  /\n\n\[(Question from team|Additional info|Rejected|Fixed by team|Closed by team) - ([^\]]*?) WIB(?: · ([^\]]*))?\]\n/;

const BLOCK_KIND = {
  "Question from team": ["Question", "bg-blue-50"],
  "Additional info": ["Additional info", "bg-slate-50"],
  Rejected: ["Rejected", "bg-red-50"],
  "Fixed by team": ["Closed · fixed", "bg-emerald-50"],
  "Closed by team": ["Closed · not a bug", "bg-slate-50"],
};

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

// "28 Dec 2026 10:42" (WIB, dari LogNote) -> Date. null bila bentuknya lain.
export function wibTime(text = "") {
  const m = text.match(/^(\d{1,2}) ([A-Za-z]{3}) (\d{4}) (\d{1,2}):(\d{2})$/);
  const month = m ? MONTHS.indexOf(m[2]) : -1;
  if (month < 0) return null;
  return new Date(Date.UTC(+m[3], month, +m[1], +m[4] - 7, +m[5]));
}

/** Balasan pelapor terakhir di Finding log: { at, body }, atau null. */
export function lastReplyAt(text) {
  const reply = splitLog(text)
    .messages.filter((m) => m.heading === "Additional info")
    .pop();
  const at = reply ? wibTime(reply.time) : null;
  return at ? { at, body: (reply.body || "").trim() } : null;
}

const VISIBLE = 2;

/** Memisahkan tulisan asli dari pesan sesudahnya. original + tail = teks utuh. */
export function splitLog(text = "") {
  const value = text || "";
  const start = value.search(LOG_BLOCK);
  if (start < 0) return { original: value, tail: "", messages: [] };
  const tail = value.slice(start);
  const parts = tail.split(new RegExp(LOG_BLOCK, "g")).slice(1);
  const messages = [];
  for (let i = 0; i < parts.length; i += 4) {
    const [heading, time, sender, body] = parts.slice(i, i + 4);
    messages.push({ heading, time, sender, body });
  }
  return { original: value.slice(0, start), tail, messages };
}

/** reporterName: sebutan untuk pelapor ("You" di portal, "Reporter" di tim). */
export default function LogMessages({ messages, reporterName = "Reporter" }) {
  const [showAll, setShowAll] = useState(false);
  if (!messages.length) return null;
  const hidden = showAll ? 0 : Math.max(0, messages.length - VISIBLE);
  return (
    <div className="space-y-1.5" data-testid="log-messages">
      {hidden > 0 && (
        <button
          type="button"
          className="text-xs font-medium text-blue-700"
          onClick={(e) => {
            e.stopPropagation();
            setShowAll(true);
          }}
        >
          Show {hidden} earlier {hidden === 1 ? "message" : "messages"}
        </button>
      )}
      <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200">
        {messages.slice(hidden).map((m, i) => {
          const [kind, tone] = BLOCK_KIND[m.heading];
          const who =
            m.heading === "Additional info" ? reporterName : m.sender || "Team";
          return (
            <div key={hidden + i} className={`px-3 py-1.5 ${tone}`}>
              <div className="flex justify-between gap-3 text-xs">
                <span className="font-semibold text-slate-700">
                  {who} · {kind}
                </span>
                <span className="shrink-0 tabular-nums text-slate-500">
                  {m.time}
                </span>
              </div>
              <div className="whitespace-pre-wrap break-words text-sm text-slate-800">
                {m.body}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
