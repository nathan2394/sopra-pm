import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/**
 * The recordings half of the weekly dashboard: which project's videos to look
 * at, the one playing, who presented it, and the notes left for them.
 *
 * Both the signed-in page and the public link render this. They differ only in
 * the `comments` adapter they pass: the public one can read a thread but has no
 * create function, so the composer renders locked rather than posting into a
 * route that would reject it. The adapter also keeps the public page on its
 * bare fetch, away from the API client whose 401 handler would bounce a reader
 * to the login screen.
 */

const clockFace = (seconds) => {
  if (seconds === null || seconds === undefined) return null;
  const whole = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor(whole / 60)).padStart(2, "0");
  const ss = String(whole % 60).padStart(2, "0");
  return `${mm}:${ss}`;
};

const shortDate = (s) =>
  s ? new Date(`${s}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";

const longDate = (s) =>
  s
    ? new Date(`${s}T00:00:00`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";

/** "Just now" for the first minute, then a plain clock time, then a date. */
const whenLabel = (iso) => {
  if (!iso) return "";
  const then = new Date(iso);
  if (Number.isNaN(then.getTime())) return "";
  const minutes = (Date.now() - then.getTime()) / 60000;
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${Math.floor(minutes)} min ago`;
  if (minutes < 60 * 24)
    return then.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return then.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

const initials = (name) =>
  (name || "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

/** Delivery states the presenter's note can be in, as the chip shows them. */
const DELIVERY_CHIP = {
  Replied: { label: "Replied", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Sent: { label: "Sent", className: "bg-blue-50 text-blue-700 border-blue-200" },
  Pending: { label: "Sending…", className: "bg-slate-50 text-slate-500 border-slate-200" },
  Failed: { label: "Not delivered", className: "bg-amber-50 text-amber-700 border-amber-200" },
};

export default function WeeklyRecordings({
  presentations,
  from,
  to,
  comments,
  // { list, counts, answer? } — the Q&A filed with a recording. The public
  // report passes no answer function, so there it renders read-only.
  qa,
  // null = the "All Project" chip; otherwise a project id. Controlled by the
  // report so its "Back to overview" button can clear the filter from outside.
  projectFilter,
  onProjectFilter,
}) {
  const setProjectFilter = onProjectFilter;
  const [currentId, setCurrentId] = useState(null);
  // The viewer's click is the gesture that lets the next video play with sound.
  const [touched, setTouched] = useState(false);
  const [tab, setTab] = useState("videos");
  const [counts, setCounts] = useState({});
  // Q&A for whatever is playing. null while it loads, so the tab can tell
  // "still loading" from "the presenter filed none".
  const [qaRows, setQaRows] = useState(null);
  // presentation_id -> { total, unanswered }, for the whole week. Drives the
  // red chip badges and the rail's Q&A markers.
  const [qaCounts, setQaCounts] = useState({});

  const byProject = useMemo(() => {
    const map = new Map();
    (presentations || []).forEach((p) => {
      if (!map.has(p.project_id)) {
        map.set(p.project_id, {
          id: p.project_id,
          code: p.project_code || p.project_name || "—",
          name: p.project_name,
          videos: [],
        });
      }
      map.get(p.project_id).videos.push(p);
    });
    return [...map.values()].sort((a, b) => b.videos.length - a.videos.length);
  }, [presentations]);

  const visible = useMemo(
    () =>
      projectFilter === null
        ? presentations || []
        : (presentations || []).filter((p) => p.project_id === projectFilter),
    [presentations, projectFilter],
  );

  // Whatever is playing has to be one of the visible videos: changing the
  // filter out from under the player would otherwise leave it on a recording
  // the list no longer shows.
  const current = useMemo(() => {
    if (!visible.length) return null;
    return visible.find((v) => v.id === currentId) || visible[0];
  }, [visible, currentId]);

  const loadCounts = useCallback(() => {
    if (!comments?.counts) return;
    comments
      .counts(from)
      .then((rows) => {
        const map = {};
        (rows || []).forEach((r) => {
          map[r.presentation_id ?? r.presentationId] = {
            total: r.total ?? r.Total ?? 0,
            unanswered: r.unanswered ?? r.Unanswered ?? 0,
          };
        });
        setCounts(map);
      })
      .catch(() => setCounts({}));
  }, [comments, from]);

  const loadQaCounts = useCallback(() => {
    if (!qa?.counts) return;
    qa.counts(from)
      .then((rows) => {
        const map = {};
        (rows || []).forEach((r) => {
          map[r.presentation_id] = { total: r.total || 0, unanswered: r.unanswered || 0 };
        });
        setQaCounts(map);
      })
      .catch(() => setQaCounts({}));
  }, [qa, from]);

  useEffect(() => {
    loadCounts();
    loadQaCounts();
  }, [loadCounts, loadQaCounts]);

  // Reloaded whenever the player moves to another recording; a failed read
  // shows as "none filed" rather than spinning forever.
  useEffect(() => {
    if (!current || !qa?.list) {
      setQaRows(current ? [] : null);
      return undefined;
    }
    let alive = true;
    setQaRows(null);
    qa.list(current.id)
      .then((rows) => alive && setQaRows(rows || []))
      .catch(() => alive && setQaRows([]));
    return () => {
      alive = false;
    };
  }, [current, qa]);

  // A new week starts on its first recording, unmuted only once clicked.
  useEffect(() => {
    setCurrentId(null);
    setTouched(false);
  }, [presentations]);

  // The red chip badge marks where Q&A is, not how much of it there is: it
  // counts the recordings in that project carrying any, so the number tells
  // you how many videos to open.
  const hasQa = (video) => (qaCounts[video.id]?.total || 0) > 0;
  const projectQaCount = (videos) => videos.filter(hasQa).length;
  const totalQaCount = projectQaCount(presentations || []);

  if (!presentations || presentations.length === 0) {
    return (
      <section
        className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-10 text-center"
        data-testid="weekly-recordings-empty"
      >
        <div className="text-sm text-slate-500">No recordings filed for this week yet.</div>
        <div className="text-xs text-slate-400 mt-1">
          They appear here as soon as someone files one on the Weekly Presenter page.
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4" data-testid="weekly-recordings">
      {/* Project filter chips */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1" data-testid="recording-chips">
        <Chip
          label="All Project"
          count={presentations.length}
          badge={totalQaCount}
          active={projectFilter === null}
          onClick={() => setProjectFilter(null)}
          testId="recording-chip-all"
        />
        {byProject.map((p) => (
          <Chip
            key={p.id}
            label={p.code}
            count={p.videos.length}
            badge={projectQaCount(p.videos)}
            active={projectFilter === p.id}
            onClick={() => setProjectFilter(p.id)}
            testId={`recording-chip-${p.id}`}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-4 items-start">
        {/* Player, what it is, and the notes on it */}
        <div className="space-y-4 min-w-0">
          <Player video={current} touched={touched} />
          {current && (
            <>
              <RecordingMeta video={current} from={from} to={to} />
              <CommentThread
                key={current.id}
                video={current}
                comments={comments}
                onChanged={loadCounts}
              />
            </>
          )}
        </div>

        {/* The week's recordings */}
        <aside
          className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden"
          data-testid="presenter-rail"
        >
          <div className="px-5 pt-4 pb-3">
            <h2 className="text-base font-bold text-slate-900">Weekly Presenter</h2>
            <div className="text-xs text-slate-500 mt-0.5">
              {presentations.length} recording{presentations.length === 1 ? "" : "s"} ·{" "}
              {longDate(from)}
            </div>
          </div>

          <div className="flex items-center gap-1 px-3 border-b border-slate-200/80">
            {[
              ["tasks", "Tasks", 0],
              ["videos", "Videos", 0],
              ["qa", "Q&A", (qaRows || []).length],
            ].map(([key, label, badge]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-3 py-2.5 text-sm border-b-2 -mb-px transition-colors ${
                  tab === key
                    ? "border-[#0033CC] text-[#0033CC] font-semibold"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
                data-testid={`rail-tab-${key}`}
              >
                {label}
                {badge > 0 && (
                  <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                    {badge}
                  </span>
                )}
              </button>
            ))}
          </div>

          {tab === "videos" && (
            <div className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
              {visible.map((v) => (
                <RailRow
                  key={v.id}
                  video={v}
                  playing={current?.id === v.id}
                  notes={counts[v.id]}
                  qaCount={qaCounts[v.id]?.total || 0}
                  onPick={() => {
                    setCurrentId(v.id);
                    setTouched(true);
                  }}
                />
              ))}
            </div>
          )}

          {tab === "tasks" && (
            <div className="p-6 text-sm text-slate-500" data-testid="rail-tasks">
              The week's task detail is in the charts below — click a bar to open it.
            </div>
          )}

          {tab === "qa" && (
            <div className="p-5 space-y-4 max-h-[560px] overflow-y-auto" data-testid="rail-qa">
              {!current && <div className="text-sm text-slate-400">No recording selected.</div>}
              {current && qaRows === null && (
                <div className="text-sm text-slate-400">Loading Q&amp;A…</div>
              )}
              {current && qaRows?.length === 0 && (
                <div className="text-sm text-slate-500" data-testid="rail-qa-empty">
                  {current.presenter_name || "The presenter"} filed no Q&amp;A with this
                  recording. It is added on the Weekly Presenter page.
                </div>
              )}
              {(qaRows || []).map((row) => (
                <QaItem
                  key={row.id}
                  row={row}
                  onAnswer={
                    qa?.answer
                      ? async (text) => {
                          const rows = await qa.answer(current.id, row.id, text);
                          setQaRows(rows || []);
                          loadQaCounts();
                        }
                      : null
                  }
                />
              ))}
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

function Chip({ label, count, badge, active, onClick, testId }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 inline-flex items-center gap-2 pl-4 pr-3 py-2 rounded-full border text-sm transition-colors ${
        active
          ? "bg-blue-50 border-blue-200 text-[#0033CC]"
          : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
      }`}
      data-testid={testId}
    >
      <span className="font-semibold">{label}</span>
      <span className={active ? "text-blue-500" : "text-slate-400"}>
        {count} video{count === 1 ? "" : "s"}
      </span>
      {badge > 0 && (
        <span
          className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[10px] font-bold inline-flex items-center justify-center"
          title={`${badge} recording${badge === 1 ? "" : "s"} with Q&A`}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

function Player({ video, touched }) {
  if (!video) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-10 text-center text-sm text-slate-400">
        No recording selected.
      </div>
    );
  }

  const params = new URLSearchParams({
    autoplay: "1",
    mute: touched ? "0" : "1",
    rel: "0",
    modestbranding: "1",
  });

  return (
    <div
      className="rounded-2xl overflow-hidden bg-slate-900 shadow-sm border border-slate-200/80"
      data-testid="recording-player"
    >
      <div className="relative w-full" style={{ paddingTop: "56.25%" }}>
        {video.video_id ? (
          <iframe
            key={`${video.video_id}-${touched}`}
            src={`https://www.youtube-nocookie.com/embed/${video.video_id}?${params}`}
            title={video.title || "Weekly recording"}
            className="absolute inset-0 w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            frameBorder="0"
            data-testid="recording-frame"
          />
        ) : (
          <a
            href={video.url}
            target="_blank"
            rel="noreferrer"
            className="absolute inset-0 flex items-center justify-center text-sm text-slate-300 hover:text-white"
          >
            This recording is not a YouTube link — open it directly
          </a>
        )}
      </div>
    </div>
  );
}

function RecordingMeta({ video, from, to }) {
  return (
    <div
      className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5"
      data-testid="recording-meta"
    >
      <div className="flex items-center gap-2 text-xs">
        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono font-semibold">
          {video.project_code || video.project_name || "—"}
        </span>
        <span className="text-slate-400">
          Weekly Presenter · {shortDate(from)}–{longDate(to)}
        </span>
      </div>

      <h3 className="text-lg font-bold text-slate-900 mt-2">
        {video.title || "Untitled recording"}
      </h3>

      <div className="flex items-center justify-between gap-3 mt-3 pt-3 border-t border-slate-100">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-full bg-slate-700 text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
            {initials(video.presenter_name)}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">
              {video.presenter_name || "No presenter recorded"}
            </div>
            <div className="text-xs text-slate-500">Presenter</div>
          </div>
        </div>
        <span className="shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          Recording ready
        </span>
      </div>

      {video.description && (
        <p className="text-sm text-slate-600 whitespace-pre-line mt-3">{video.description}</p>
      )}
    </div>
  );
}

/**
 * One question from the Q&A the presenter filed, and — for a signed-in reader
 * — the way to answer it without leaving the dashboard. The public report
 * passes no onAnswer, so there it is read-only.
 *
 * Answering replaces the stored answer rather than appending, and clearing the
 * box puts the question back to open, which is what the endpoint does with an
 * empty string.
 */
function QaItem({ row, onAnswer }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(row.answer || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const submit = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await onAnswer(text.trim());
      setOpen(false);
    } catch {
      setError("Could not save that answer");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid={`qa-${row.id}`}>
      <div className="text-sm font-semibold text-slate-900">{row.question}</div>

      {!open && (
        <>
          {row.answer ? (
            <p className="text-sm text-slate-600 whitespace-pre-line mt-1">{row.answer}</p>
          ) : (
            <p className="text-xs text-amber-700 mt-1">Still open — no answer filed.</p>
          )}
          {onAnswer && (
            <button
              type="button"
              onClick={() => {
                setText(row.answer || "");
                setOpen(true);
              }}
              className="mt-1 text-xs font-semibold text-[#0033CC] hover:underline"
              data-testid={`qa-answer-${row.id}`}
            >
              {row.answer ? "Edit answer" : "Answer"}
            </button>
          )}
        </>
      )}

      {open && (
        <div className="mt-2 rounded-lg border border-slate-200 p-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            autoFocus
            placeholder="Answer this question…"
            className="w-full text-sm text-slate-800 placeholder:text-slate-400 resize-y outline-none"
            data-testid={`qa-answer-body-${row.id}`}
          />
          <div className="flex items-center justify-between gap-2 mt-1">
            <span className="text-[11px] text-slate-400">
              {text.trim() ? "Replaces the filed answer" : "Leaving it empty reopens the question"}
            </span>
            <span className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setError(null);
                }}
                className="px-3 py-1 text-xs text-slate-500 hover:text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={saving}
                className="px-3 py-1 rounded-lg bg-[#0033CC] text-white text-xs font-semibold disabled:opacity-40 hover:bg-[#0028A3]"
                data-testid={`qa-answer-save-${row.id}`}
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </span>
          </div>
          {error && <div className="text-xs text-red-600 mt-1">{error}</div>}
        </div>
      )}
    </div>
  );
}

function RailRow({ video, playing, notes, qaCount, onPick }) {
  return (
    <button
      type="button"
      onClick={onPick}
      className={`w-full text-left px-4 py-3 flex gap-3 hover:bg-slate-50 transition-colors ${
        playing ? "bg-blue-50/60" : ""
      }`}
      data-testid={`rail-video-${video.id}`}
    >
      <div className="relative shrink-0">
        {video.video_id ? (
          <img
            src={`https://i.ytimg.com/vi/${video.video_id}/default.jpg`}
            alt=""
            className="w-20 h-12 object-cover rounded-lg bg-slate-200"
            loading="lazy"
          />
        ) : (
          <div className="w-20 h-12 rounded-lg bg-slate-200" />
        )}
        {playing && (
          <span className="absolute -top-1 -left-1 px-1.5 py-0.5 rounded-full bg-[#0033CC] text-white text-[9px] font-bold tracking-wide">
            NOW PLAYING
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div
          className={`text-sm font-semibold leading-snug ${
            playing ? "text-[#0033CC]" : "text-slate-900"
          }`}
        >
          {video.title || "Untitled recording"}
        </div>
        <div className="text-xs text-slate-500 mt-0.5 truncate">
          {[video.presenter_name, video.project_code].filter(Boolean).join(" · ") || "—"}
        </div>
        <div className="flex items-center gap-2 mt-1">
          {notes?.total > 0 && (
            <span className="text-xs text-slate-400">
              {notes.total} comment{notes.total === 1 ? "" : "s"}
            </span>
          )}
          {qaCount > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-red-50 text-red-600 text-[10px] font-bold">
              Q&amp;A {qaCount}
            </span>
          )}
        </div>
      </div>
      {notes?.unanswered > 0 && (
        <span
          className="w-2 h-2 rounded-full bg-[#0033CC] shrink-0 mt-1.5"
          title={`${notes.unanswered} waiting on a reply`}
        />
      )}
    </button>
  );
}

/**
 * The notes on one recording. A note can be pinned to a moment in the video,
 * which is what the "02:15" chip is — typed as mm:ss, stored as whole seconds.
 */
function CommentThread({ video, comments, onChanged }) {
  const [thread, setThread] = useState(null);
  const [error, setError] = useState(null);
  const [body, setBody] = useState("");
  const [at, setAt] = useState("");
  const [saving, setSaving] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(() => {
    if (!comments?.list) {
      setThread([]);
      return;
    }
    comments
      .list(video.id)
      .then((rows) => alive.current && setThread(rows || []))
      .catch(() => alive.current && setThread([]));
  }, [comments, video.id]);

  useEffect(() => {
    setThread(null);
    setError(null);
    setBody("");
    setAt("");
    load();
  }, [load]);

  const presenter = video.presenter_name;
  const canComment = Boolean(comments?.create);
  const count = (thread || []).reduce((n, c) => n + 1 + (c.replies?.length || 0), 0);

  // "2:15" and "02:15" both mean 135 seconds; a bare number means seconds.
  const parseAt = (value) => {
    const text = value.trim();
    if (!text) return null;
    const parts = text.split(":");
    if (parts.length === 1 && /^\d+$/.test(parts[0])) return Number(parts[0]);
    if (parts.length === 2 && /^\d+$/.test(parts[0]) && /^\d{1,2}$/.test(parts[1]))
      return Number(parts[0]) * 60 + Number(parts[1]);
    return undefined; // unparseable, as distinct from "not given"
  };

  const send = async () => {
    const text = body.trim();
    if (!text || saving) return;
    const seconds = parseAt(at);
    if (seconds === undefined) {
      setError("Timestamp should look like 2:15");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await comments.create(video.id, { body: text, at_seconds: seconds });
      if (!alive.current) return;
      setBody("");
      setAt("");
      load();
      onChanged?.();
    } catch (e) {
      if (alive.current) setError("Could not save that comment");
    } finally {
      if (alive.current) setSaving(false);
    }
  };

  return (
    <div
      className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-5"
      data-testid="recording-comments"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Owner comments</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {presenter ? `Share notes with ${presenter} on this recording` : "Notes on this recording"}
          </p>
        </div>
        <span className="shrink-0 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
          {count} comment{count === 1 ? "" : "s"}
        </span>
      </div>

      {canComment ? (
        <div className="mt-4 rounded-xl border border-slate-200 p-3" data-testid="comment-composer">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={3}
            placeholder={presenter ? `Write a comment for ${presenter}…` : "Write a comment…"}
            className="w-full text-sm text-slate-800 placeholder:text-slate-400 resize-y outline-none"
            data-testid="comment-body"
          />
          <div className="flex items-center gap-2 mt-2">
            <input
              value={at}
              onChange={(e) => setAt(e.target.value)}
              placeholder="02:15"
              aria-label="Point in the recording this note is about"
              className="w-20 px-2 py-1 rounded-md bg-blue-50 border border-blue-100 text-[#0033CC] text-xs font-mono text-center outline-none"
              data-testid="comment-at"
            />
            <span className="text-xs text-slate-400">optional timestamp</span>
          </div>
          <div className="flex items-center justify-between gap-3 mt-3 pt-3 border-t border-slate-100">
            <span className="text-xs text-slate-400">
              {presenter
                ? `Will be sent to ${presenter} on Telegram`
                : "No presenter on this recording — nowhere to send it"}
            </span>
            <button
              type="button"
              onClick={send}
              disabled={!body.trim() || saving}
              className="px-4 py-1.5 rounded-lg bg-[#0033CC] text-white text-sm font-semibold disabled:opacity-40 hover:bg-[#0028A3]"
              data-testid="comment-send"
            >
              {saving ? "Sending…" : "Send"}
            </button>
          </div>
          {error && (
            <div className="text-xs text-red-600 mt-2" data-testid="comment-error">
              {error}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-400">
          Sign in to leave a note for the presenter.
        </div>
      )}

      <div className="mt-4 space-y-3">
        {thread === null && <div className="text-xs text-slate-400">Loading comments…</div>}
        {thread !== null && thread.length === 0 && (
          <div className="text-xs text-slate-400" data-testid="comment-empty">
            No comments on this recording yet.
          </div>
        )}
        {(thread || []).map((c) => (
          <Comment
            key={c.id}
            comment={c}
            onReply={
              canComment
                ? async (text) => {
                    await comments.create(video.id, { body: text, parent_id: c.id });
                    load();
                    onChanged?.();
                  }
                : null
            }
          />
        ))}
      </div>
    </div>
  );
}

/**
 * One note, and — at the top level — its replies.
 *
 * Replies are passed in as children rather than drawn by recursing into this
 * component. The thread is only ever one level deep (the API refuses a reply to
 * a reply), so nothing is lost, and the visual-edits babel plugin this project
 * loads in dev mode overflows its stack on any component that references
 * itself, directly or through another component.
 */
function CommentCard({ comment, nested = false, children }) {
  const chip = DELIVERY_CHIP[comment.delivery_status] || null;
  const stamp = clockFace(comment.at_seconds);

  return (
    <div
      className={nested ? "pl-4 border-l-2 border-slate-100" : "border-t border-slate-100 pt-3"}
      data-testid={`comment-${comment.id}`}
    >
      <div className="flex items-start gap-3">
        <span className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center justify-center shrink-0">
          {initials(comment.author_name)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-semibold text-slate-900">
              {comment.author_name || "Unknown"}
            </span>
            {comment.source === "Telegram" && (
              <span className="text-xs text-slate-400">via Telegram</span>
            )}
            <span className="text-xs text-slate-400">{whenLabel(comment.created_at)}</span>
            {!nested && chip && (
              <span
                className={`ml-auto px-2 py-0.5 rounded-full border text-[11px] font-semibold ${chip.className}`}
              >
                {chip.label}
              </span>
            )}
          </div>
          <div className="flex items-start gap-2 mt-1">
            {stamp && (
              <span className="shrink-0 px-1.5 py-0.5 rounded bg-blue-50 text-[#0033CC] text-[11px] font-mono">
                {stamp}
              </span>
            )}
            <p className="text-sm text-slate-700 whitespace-pre-line">{comment.body}</p>
          </div>

          {children}
        </div>
      </div>
    </div>
  );
}

function Comment({ comment, onReply }) {
  const replies = comment.replies || [];
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const text = body.trim();
    if (!text || saving) return;
    setSaving(true);
    try {
      await onReply(text);
      setBody("");
      setOpen(false);
    } catch {
      // The thread reloads on success; on failure the draft is kept so the
      // words are not lost, and the composer stays open to try again.
      setSaving(false);
      return;
    }
    setSaving(false);
  };

  return (
    <CommentCard comment={comment}>
      {replies.length > 0 && (
        <div className="mt-3 space-y-3">
          {replies.map((r) => (
            <CommentCard key={r.id} comment={r} nested />
          ))}
        </div>
      )}

      {onReply && !open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-2 text-xs font-semibold text-[#0033CC] hover:underline"
          data-testid={`comment-reply-${comment.id}`}
        >
          Reply
        </button>
      )}

      {onReply && open && (
        <div className="mt-2 rounded-lg border border-slate-200 p-2">
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={2}
            autoFocus
            placeholder={`Reply to ${comment.author_name || "this note"}…`}
            className="w-full text-sm text-slate-800 placeholder:text-slate-400 resize-y outline-none"
            data-testid={`comment-reply-body-${comment.id}`}
          />
          <div className="flex items-center justify-end gap-2 mt-1">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setBody("");
              }}
              className="px-3 py-1 text-xs text-slate-500 hover:text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={!body.trim() || saving}
              className="px-3 py-1 rounded-lg bg-[#0033CC] text-white text-xs font-semibold disabled:opacity-40 hover:bg-[#0028A3]"
              data-testid={`comment-reply-send-${comment.id}`}
            >
              {saving ? "Sending…" : "Reply"}
            </button>
          </div>
        </div>
      )}
    </CommentCard>
  );
}
