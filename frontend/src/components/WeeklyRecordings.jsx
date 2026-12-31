import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChatCircle,
  Check,
  Checks,
  FileVideo,
  ListChecks,
  PaperPlaneTilt,
  Play,
} from "@phosphor-icons/react";
import { taskStatus } from "@/lib/constants";
import { groupByItem } from "@/lib/insights";
import { loadYouTubeApi } from "@/lib/youtube";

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
  s
    ? new Date(`${s}T00:00:00`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
      })
    : "";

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
  // The API sends UTC without a zone, which a browser would read as local time.
  const then = new Date(/(Z|[+-]\d\d:\d\d)$/.test(iso) ? iso : `${iso}Z`);
  if (Number.isNaN(then.getTime())) return "";
  const minutes = (Date.now() - then.getTime()) / 60000;
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${Math.floor(minutes)} min ago`;
  if (minutes < 60 * 24)
    return then.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
    });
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
  Replied: {
    label: "Replied",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  Sent: {
    label: "Sent",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  Pending: {
    label: "Sending…",
    className: "bg-slate-50 text-slate-500 border-slate-200",
  },
  Failed: {
    label: "Not delivered",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
};

export default function WeeklyRecordings({
  presentations,
  from,
  to,
  comments,
  qa,
  // The week's tasks, for the Tasks tab.
  tasks,
  // null = the "All Project" chip; otherwise a project id. Controlled by the
  // report so its "Back to overview" button can clear the filter from outside.
  projectFilter,
  onProjectFilter,
  // Opens the report on the week holding this date.
  onGoToWeek,
}) {
  const setProjectFilter = onProjectFilter;
  const [currentId, setCurrentId] = useState(null);
  // The viewer's click is the gesture that lets the next video play with sound.
  const [touched, setTouched] = useState(false);
  // null until a tab is clicked, so a week without recordings opens on Tasks.
  const [pickedTab, setTab] = useState(null);
  const [counts, setCounts] = useState({});
  // Where the viewer last paused: { videoId, seconds, seq }. seq makes pausing
  // twice on the same second still count as a new pause.
  const [pausedAt, setPausedAt] = useState(null);
  // The YouTube player once it answers commands, and which recording it plays.
  const playerRef = useRef(null);
  const [readyId, setReadyId] = useState(null);
  const playerBox = useRef(null);

  const handleReady = useCallback((videoId, player) => {
    playerRef.current = player;
    setReadyId(videoId);
  }, []);

  const handlePause = useCallback((videoId, seconds) => {
    setPausedAt((p) => ({ videoId, seconds, seq: (p?.seq || 0) + 1 }));
  }, []);

  const seekTo = useCallback((seconds) => {
    const player = playerRef.current;
    if (!player) return;
    player.seekTo(seconds, true);
    player.playVideo();
    playerBox.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  // The report sends every recording ever filed; this panel is about one week,
  // newest first. Ids are handed out in the order recordings are added.
  const recordings = useMemo(
    () =>
      (presentations || [])
        .filter((p) => p.week_start >= from && p.week_start <= to)
        .sort((a, b) => b.id - a.id),
    [presentations, from, to],
  );

  // Every project with something to show this week. One without a recording
  // still needs a chip: it is the only way to narrow the task list to it.
  const byProject = useMemo(() => {
    const map = new Map();
    const entry = (row) => {
      if (!map.has(row.project_id)) {
        map.set(row.project_id, {
          id: row.project_id,
          code: row.project_code || row.project_name || "—",
          videos: 0,
          tasks: 0,
        });
      }
      return map.get(row.project_id);
    };
    recordings.forEach((p) => (entry(p).videos += 1));
    (tasks || []).forEach((t) => t.project_id != null && (entry(t).tasks += 1));
    return [...map.values()].sort(
      (a, b) => b.videos - a.videos || b.tasks - a.tasks,
    );
  }, [recordings, tasks]);

  const visible = useMemo(
    () =>
      projectFilter === null
        ? recordings
        : recordings.filter((p) => p.project_id === projectFilter),
    [recordings, projectFilter],
  );

  const taskGroups = useMemo(
    () =>
      groupByItem(
        (tasks || []).filter(
          (t) => projectFilter === null || t.project_id === projectFilter,
        ),
      ),
    [tasks, projectFilter],
  );

  // A project picked in one week may have nothing, and so no chip, in the
  // next. Without this its filter would stay on with nothing to clear it.
  useEffect(() => {
    if (
      projectFilter !== null &&
      !byProject.some((p) => p.id === projectFilter)
    )
      setProjectFilter(null);
  }, [byProject, projectFilter, setProjectFilter]);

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

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  // A new week starts on its first recording, unmuted only once clicked.
  useEffect(() => {
    setCurrentId(null);
    setTouched(false);
  }, [presentations]);

  // An empty week looks like lost data without a way to where the recordings are.
  const latestWeek = (presentations || []).reduce(
    (max, p) => (p.week_start > max ? p.week_start : max),
    "",
  );
  const latestLink = latestWeek && onGoToWeek && (
    <button
      type="button"
      onClick={() => onGoToWeek(latestWeek)}
      className="mt-4 px-4 py-2 rounded-lg border border-blue-200 bg-blue-50 text-sm font-semibold text-[#0033CC] hover:bg-blue-100 print:hidden"
      data-testid="go-latest-recordings"
    >
      View latest recordings · {longDate(latestWeek)}
    </button>
  );

  const tab = pickedTab || (recordings.length ? "videos" : "tasks");

  if (recordings.length === 0 && !tasks?.length) {
    return (
      <section
        className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-10 text-center"
        data-testid="weekly-recordings-empty"
      >
        <div className="text-sm text-slate-500">
          No recordings filed for this week yet.
        </div>
        <div className="text-xs text-slate-400 mt-1">
          They appear here as soon as someone files one on the Weekly Presenter
          page.
        </div>
        {latestLink}
      </section>
    );
  }

  return (
    <section className="space-y-4" data-testid="weekly-recordings">
      {/* Project filter chips */}
      <div
        className="flex items-center gap-2 overflow-x-auto pb-1"
        data-testid="recording-chips"
      >
        <Chip
          label="All Project"
          videos={recordings.length}
          tasks={tasks?.length || 0}
          active={projectFilter === null}
          onClick={() => setProjectFilter(null)}
          testId="recording-chip-all"
        />
        {byProject.map((p) => (
          <Chip
            key={p.id}
            label={p.code}
            videos={p.videos}
            tasks={p.tasks}
            active={projectFilter === p.id}
            onClick={() => {
              setProjectFilter(p.id);
              if (p.videos === 0) setTab("tasks");
            }}
            testId={`recording-chip-${p.id}`}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px] gap-4">
        {/* Player, what it is, and the notes on it */}
        <div className="space-y-4 min-w-0">
          <div ref={playerBox}>
            <Player
              video={current}
              touched={touched}
              onReady={handleReady}
              onPause={handlePause}
            />
          </div>
          {current && (
            <>
              <RecordingMeta video={current} from={from} to={to} />
              <Discussion
                video={current}
                presentations={recordings}
                comments={comments}
                commentCount={counts[current.id]?.total || 0}
                qa={qa}
                onChanged={loadCounts}
                pausedAt={pausedAt}
                onSeek={readyId === current.id ? seekTo : null}
              />
            </>
          )}
        </div>

        {/* The week's tasks and recordings. A fixed height on a wide screen, so
            a long comment thread beside it does not stretch it. */}
        <aside
          className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden flex flex-col lg:h-[860px] lg:self-start"
          data-testid="presenter-rail"
        >
          <div className="px-5 py-4 border-b border-slate-200/80">
            <h2 className="text-base font-bold text-slate-900">
              Weekly Presenter
            </h2>
            <div className="text-sm text-slate-500 mt-0.5">
              {recordings.length} recording{recordings.length === 1 ? "" : "s"}{" "}
              · {longDate(from)}
            </div>
          </div>

          <div className="flex px-3 border-b border-slate-200/80">
            {[
              ["tasks", "Tasks", ListChecks],
              ["videos", "Videos", FileVideo],
            ].map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                aria-pressed={tab === key}
                className={`flex-1 inline-flex items-center justify-center gap-2 py-3 text-sm border-b-2 -mb-px transition-colors ${
                  tab === key
                    ? "border-[#0033CC] text-[#0033CC] font-semibold"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
                data-testid={`rail-tab-${key}`}
              >
                <Icon size={18} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          <div
            // Remounted per list, so a new one opens at its top.
            key={`${tab}-${projectFilter}`}
            className="max-h-[640px] lg:max-h-none lg:flex-1 lg:min-h-0 overflow-y-auto"
            data-testid="rail-scroll"
          >
            {tab === "tasks" ? (
              <TaskList groups={taskGroups} />
            ) : (
              <div className="divide-y divide-slate-200/80">
                {visible.length === 0 && (
                  <div
                    className="p-6 text-sm text-slate-500"
                    data-testid="rail-videos-empty"
                  >
                    {recordings.length === 0 ? (
                      <>
                        <div>No recordings filed for this week yet.</div>
                        {latestLink}
                      </>
                    ) : (
                      "No recordings for this project this week."
                    )}
                  </div>
                )}
                {visible.map((v) => (
                  <RailRow
                    key={v.id}
                    video={v}
                    playing={current?.id === v.id}
                    notes={counts[v.id]}
                    onPick={() => {
                      setCurrentId(v.id);
                      setTouched(true);
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}

function Chip({ label, videos, tasks, active, onClick, testId }) {
  // Tasks only stand in where there is nothing to watch.
  const [count, unit] = videos || !tasks ? [videos, "video"] : [tasks, "task"];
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
        {`${count} ${unit}${count === 1 ? "" : "s"}`}
      </span>
    </button>
  );
}

function Player({ video, touched, onReady, onPause }) {
  const frame = useRef(null);
  const id = video?.id;
  const youtubeId = video?.video_id;

  // Listens to the embed below. If the API cannot load, the video still plays
  // and timestamps are typed by hand. The player is never destroy()ed: that
  // would remove an iframe React owns.
  useEffect(() => {
    if (!youtubeId) return undefined;
    let alive = true;
    loadYouTubeApi()
      .then((YT) => {
        if (!alive || !frame.current) return;
        new YT.Player(frame.current, {
          events: {
            onReady: (e) => alive && onReady(id, e.target),
            onStateChange: (e) => {
              if (alive && e.data === YT.PlayerState.PAUSED)
                onPause(id, Math.floor(e.target.getCurrentTime()));
            },
          },
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
      onReady(null, null);
    };
  }, [id, youtubeId, touched, onReady, onPause]);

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
    enablejsapi: "1",
    origin: window.location.origin,
  });

  return (
    <div
      className="rounded-2xl overflow-hidden bg-slate-900 shadow-sm border border-slate-200/80"
      data-testid="recording-player"
    >
      <div className="relative w-full" style={{ paddingTop: "56.25%" }}>
        {video.video_id ? (
          <iframe
            key={`${video.id}-${video.video_id}-${touched}`}
            ref={frame}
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
        <p className="text-sm text-slate-600 whitespace-pre-line mt-3">
          {video.description}
        </p>
      )}
    </div>
  );
}

/** The week's tasks under their backlog items, each with who did it. */
function TaskList({ groups }) {
  if (groups.length === 0)
    return (
      <div
        className="p-6 text-sm text-slate-500"
        data-testid="rail-tasks-empty"
      >
        No tasks logged for this week.
      </div>
    );

  return (
    <div className="divide-y divide-slate-200/80" data-testid="rail-tasks">
      {groups.map((g) => (
        <div
          key={g.id}
          className="divide-y divide-slate-200/80"
          data-testid={`rail-item-${g.id}`}
        >
          <div className="px-5 py-3 bg-slate-50">
            <div className="text-xs text-slate-500">{g.wbRef}</div>
            <div className="text-sm font-bold text-slate-900 mt-1 break-words">
              {g.title}
            </div>
            <div className="text-xs text-slate-500 uppercase mt-1.5">
              {[`${g.done}/${g.tasks.length} done`, g.status]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>
          {g.tasks.map((t) => {
            const done = taskStatus(t.status) === "Complete";
            return (
              <div
                key={t.id}
                className="px-5 py-3"
                data-testid={`rail-task-${t.id}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="text-sm font-semibold text-slate-900">
                    {t.assignee_name || "Unassigned"}
                  </span>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-lg text-xs font-medium ${
                      done
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-blue-50 text-blue-700"
                    }`}
                  >
                    {done ? "Completed" : "In Progress"}
                  </span>
                </div>
                <p className="text-sm text-slate-600 whitespace-pre-line break-words mt-1.5">
                  {t.title}
                </p>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function RailRow({ video, playing, notes, onPick }) {
  const total = notes?.total || 0;
  return (
    <button
      type="button"
      onClick={onPick}
      aria-current={playing || undefined}
      className={`w-full text-left px-3 py-3 flex gap-3 transition-colors ${
        playing ? "bg-blue-50/70" : "hover:bg-slate-50"
      }`}
      data-testid={`rail-video-${video.id}`}
    >
      <div className="relative shrink-0 w-28 h-20 rounded-lg overflow-hidden bg-slate-200">
        {video.video_id && (
          <img
            src={`https://i.ytimg.com/vi/${video.video_id}/mqdefault.jpg`}
            alt=""
            className="w-full h-full object-cover"
            loading="lazy"
          />
        )}
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="w-8 h-8 rounded-full bg-white/90 shadow-sm flex items-center justify-center">
            <Play
              size={14}
              weight="fill"
              className="text-[#0033CC]"
              aria-hidden="true"
            />
          </span>
        </span>
        {playing && (
          <span className="absolute top-1 left-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#0033CC] text-white text-[9px] font-semibold">
            <span className="w-1 h-1 rounded-full bg-white" />
            NOW PLAYING
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold leading-snug text-slate-900 line-clamp-2 break-words">
          {video.title || "Untitled recording"}
        </div>
        <div className="text-xs text-slate-500 mt-1 truncate">
          {[video.presenter_name, video.project_code]
            .filter(Boolean)
            .join(" · ") || "—"}
        </div>
        {total > 0 && (
          <div className="flex items-center gap-1.5 mt-1.5 text-xs text-slate-500">
            <ChatCircle size={14} aria-hidden="true" />
            {total} comment{total === 1 ? "" : "s"}
          </div>
        )}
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
 * What was said about the playing recording: the owner's comments, and the Q&A
 * filed on the Weekly Presenter page. The picked tab survives a change of
 * video, and both stay mounted so switching never loses a draft.
 */
function Discussion({
  video,
  presentations,
  comments,
  commentCount,
  qa,
  onChanged,
  pausedAt,
  onSeek,
}) {
  const [tab, setTab] = useState("comments");
  // The Q&A covers the whole project, so it gathers every recording the
  // project has this week. A string, so a new array with the same recordings
  // does not reload it and lose a half-typed answer.
  const siblings = (presentations || []).filter(
    (p) => p.project_id === video.project_id,
  );
  const ids = (siblings.length ? siblings : [video]).map((p) => p.id).join(",");
  const presenterOf = (id) =>
    siblings.find((p) => p.id === id)?.presenter_name || null;
  const projectCode = video.project_code || video.project_name;

  // { ids, rows } for the recordings it was read for; rows is null if that failed.
  const [loaded, setLoaded] = useState(null);

  useEffect(() => {
    let alive = true;
    setLoaded(null);
    (qa?.list
      ? Promise.all(ids.split(",").map((id) => qa.list(Number(id))))
      : Promise.resolve([])
    )
      .then(
        (lists) =>
          alive && setLoaded({ ids, rows: lists.flatMap((l) => l || []) }),
      )
      .catch(() => alive && setLoaded({ ids, rows: null }));
    return () => {
      alive = false;
    };
  }, [qa, ids]);

  const ready = loaded?.ids === ids;
  const rows = ready ? loaded.rows : null;
  const openQuestions = (rows || []).filter((r) => !r.answer).length;
  const presenter = video.presenter_name;

  // Active tab: blue pill. Q&A with open questions: red when active, amber when not.
  const badgeClass = (key) => {
    const active = tab === key;
    if (key === "qa" && openQuestions > 0)
      return active ? "bg-red-600 text-white" : "bg-amber-100 text-amber-700";
    return active ? "bg-blue-50 text-[#0033CC]" : "bg-slate-100 text-slate-600";
  };

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
      <div className="flex px-5 gap-6 border-b border-slate-200/80">
        {[
          ["comments", "Video comments", commentCount],
          ["qa", projectCode ? `Q&A project ${projectCode}` : "Q&A", rows?.length],
        ].map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            aria-pressed={tab === key}
            className={`inline-flex items-center gap-2 py-3 text-sm border-b-2 -mb-px transition-colors ${
              tab === key
                ? "border-[#0033CC] text-[#0033CC] font-semibold"
                : "border-transparent text-slate-500 hover:text-slate-700"
            }`}
            data-testid={`discussion-tab-${key}`}
          >
            {label}
            {count !== undefined && (
              <span
                className={`min-w-[1.5rem] px-2 py-0.5 rounded-full text-xs font-semibold ${badgeClass(key)}`}
              >
                {count}
              </span>
            )}
          </button>
        ))}
      </div>
      <p className="px-5 py-2 text-xs text-slate-500 border-b border-slate-200/80">
        {tab === "qa"
          ? `Questions and answers for the whole ${projectCode || ""} project this week.`
          : presenter
            ? `Share notes with ${presenter} on this recording`
            : "Notes on this recording"}
      </p>

      <div hidden={tab !== "comments"}>
        <CommentThread
          key={video.id}
          video={video}
          comments={comments}
          onChanged={onChanged}
          pausedAt={pausedAt}
          onSeek={onSeek}
        />
      </div>

      <div hidden={tab !== "qa"} data-testid="recording-qa">
        {!ready && (
          <div className="p-5 text-xs text-slate-400">Loading Q&amp;A…</div>
        )}
        {ready && rows === null && (
          <div className="p-5 text-xs text-red-600" data-testid="qa-error">
            Could not load the Q&amp;A for this project.
          </div>
        )}
        {rows?.length === 0 && (
          <div className="p-5 text-xs text-slate-400" data-testid="qa-empty">
            No Q&amp;A for this project this week yet. Questions are added on the Weekly
            Presenter page.
          </div>
        )}
        {rows?.map((row) => (
          <div
            key={row.id}
            className="px-5 py-4 border-b border-slate-100 last:border-b-0"
          >
            <QaItem
              row={row}
              asker={presenterOf(row.presentation_id) || presenter}
              projectCode={projectCode}
              onAnswer={
                qa?.answer
                  ? async (text) => {
                      const next = await qa.answer(
                        row.presentation_id,
                        row.id,
                        text,
                      );
                      // Only this question changes. The viewer may have moved
                      // to another project by now.
                      const saved = (next || []).find((n) => n.id === row.id);
                      setLoaded((l) =>
                        saved && l?.ids === ids && l.rows
                          ? {
                              ids,
                              rows: l.rows.map((o) =>
                                o.id === row.id ? saved : o,
                              ),
                            }
                          : l,
                      );
                    }
                  : null
              }
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function Avatar({ name, small = false }) {
  return (
    <span
      className={`${
        small ? "w-7 h-7 text-[10px]" : "w-9 h-9 text-xs"
      } rounded-full bg-sky-50 border border-sky-100 text-sky-700 font-bold inline-flex items-center justify-center shrink-0`}
    >
      {initials(name)}
    </span>
  );
}

function StatusChip({ label, className, icon: Icon }) {
  return (
    <span
      className={`ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-semibold ${className}`}
    >
      {Icon && <Icon size={12} weight="bold" />}
      {label}
    </span>
  );
}

/**
 * The always-open "Input answer… / Reply" row under a comment or a question.
 * The draft is kept when sending fails, so the words are not lost.
 */
function InlineReply({
  placeholder,
  initial = "",
  label = "Reply",
  // The label while the box is empty, for a text that may be cleared.
  emptyLabel,
  onSubmit,
  onCancel,
  inputRef,
  inputTestId,
  sendTestId,
}) {
  const [text, setText] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const submit = async () => {
    const value = text.trim();
    if ((!value && !emptyLabel) || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit(value);
      setText("");
    } catch {
      setError("Could not send that. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-end justify-end gap-2">
        <textarea
          ref={inputRef}
          rows={Math.min(6, Math.max(initial ? 3 : 1, text.split("\n").length))}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              // Clearing takes the button, never a stray Enter.
              if (text.trim()) submit();
            }
          }}
          placeholder={placeholder}
          aria-label={placeholder}
          className={`${onCancel ? "w-full" : "flex-1"} min-w-0 min-h-10 px-3 py-[9px] resize-none rounded-lg border border-slate-200 bg-white text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-[#0033CC]`}
          data-testid={inputTestId}
        />
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="h-10 px-3 text-sm text-slate-500 hover:text-slate-700"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={(!text.trim() && !emptyLabel) || saving}
          className="h-10 px-4 inline-flex items-center gap-2 rounded-lg bg-[#0033CC] text-white text-sm font-semibold disabled:opacity-50 hover:bg-[#0028A3]"
          data-testid={sendTestId}
        >
          <PaperPlaneTilt size={16} weight="bold" />
          {saving ? "Sending…" : (!text.trim() && emptyLabel) || label}
        </button>
      </div>
      {error && <div className="text-xs text-red-600 mt-1">{error}</div>}
    </div>
  );
}

/**
 * One question from the Q&A the presenter filed. The presenter is shown as the
 * asker, since they file it. An answer read from YouTube has no known author
 * and is headed "Answer".
 */
function QaItem({ row, asker, projectCode, onAnswer }) {
  const [editing, setEditing] = useState(false);
  const answered = Boolean(row.answer);

  return (
    <div className="flex items-start gap-3" data-testid={`qa-${row.id}`}>
      <Avatar name={asker} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold text-slate-900">
            {asker || "Presenter"}
          </span>
          <span className="text-xs text-slate-400">
            {whenLabel(row.created_at)}
          </span>
          {projectCode && (
            <span className="px-2 py-0.5 rounded-full border border-slate-200 text-[11px] font-semibold text-slate-700">
              {projectCode}
            </span>
          )}
          {answered ? (
            <StatusChip
              label="Replied"
              icon={Checks}
              className="bg-emerald-50 text-emerald-700 border-emerald-200"
            />
          ) : (
            <StatusChip
              label="New"
              className="bg-red-50 text-red-600 border-red-200"
            />
          )}
        </div>
        <p className="mt-1 text-sm text-slate-700 whitespace-pre-line break-words">
          {row.question}
        </p>

        {answered && !editing && (
          <div className="mt-3 rounded-xl bg-slate-50 border border-slate-100 p-3">
            <div className="text-xs text-slate-400">
              <span className="font-semibold text-slate-700">
                {row.answered_by || "Answer"}
              </span>
              {row.updated_at && ` · ${whenLabel(row.updated_at)}`}
            </div>
            <p className="mt-1 text-sm text-slate-700 whitespace-pre-line break-words">
              {row.answer}
            </p>
            {onAnswer && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="mt-1 text-xs font-semibold text-[#0033CC] hover:underline"
                data-testid={`qa-answer-${row.id}`}
              >
                Edit answer
              </button>
            )}
          </div>
        )}

        {onAnswer && (!answered || editing) && (
          <InlineReply
            key={editing ? "edit" : "new"}
            initial={editing ? row.answer : ""}
            label={editing ? "Save" : "Reply"}
            emptyLabel={editing ? "Clear answer" : undefined}
            placeholder="Input answer…"
            onSubmit={async (text) => {
              await onAnswer(text);
              setEditing(false);
            }}
            onCancel={editing ? () => setEditing(false) : null}
            inputTestId={`qa-answer-body-${row.id}`}
            sendTestId={`qa-answer-save-${row.id}`}
          />
        )}
      </div>
    </div>
  );
}

/**
 * The notes on one recording. A note can be pinned to a moment in the video,
 * which is what the "02:15" chip is — filled in by pausing the video or typed
 * as mm:ss, stored as whole seconds.
 */
function CommentThread({ video, comments, onChanged, pausedAt, onSeek }) {
  const [thread, setThread] = useState(null);
  const [error, setError] = useState(null);
  const [body, setBody] = useState("");
  const [at, setAt] = useState("");
  const [saving, setSaving] = useState(false);
  const alive = useRef(true);
  // A timestamp typed by hand is not overwritten by a later pause.
  const typedAt = useRef(false);
  // A pause from before this thread opened is stale, so it starts as seen.
  const seenPause = useRef(pausedAt?.seq);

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

  useEffect(() => {
    if (!pausedAt || pausedAt.seq === seenPause.current) return;
    seenPause.current = pausedAt.seq;
    if (pausedAt.videoId !== video.id || typedAt.current) return;
    setAt(clockFace(pausedAt.seconds));
    setError(null);
  }, [pausedAt, video.id]);

  const clearAt = () => {
    typedAt.current = false;
    setAt("");
  };

  const presenter = video.presenter_name;
  const canComment = Boolean(comments?.create);

  // "2:15" and "02:15" both mean 135 seconds; a bare number means seconds.
  const parseAt = (value) => {
    const text = value.trim();
    if (!text) return null;
    const parts = text.split(":");
    if (parts.length === 1 && /^\d+$/.test(parts[0])) return Number(parts[0]);
    if (
      parts.length === 2 &&
      /^\d+$/.test(parts[0]) &&
      /^\d{1,2}$/.test(parts[1])
    )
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
      clearAt();
      load();
      onChanged?.();
    } catch (e) {
      if (alive.current) setError("Could not save that comment");
    } finally {
      if (alive.current) setSaving(false);
    }
  };

  return (
    <div data-testid="recording-comments">
      <div className="p-5 border-b border-slate-200/80">
        {canComment ? (
          <div
            className="rounded-xl border border-slate-200 bg-slate-50"
            data-testid="comment-composer"
          >
            <div className="p-3">
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                rows={3}
                placeholder={
                  presenter
                    ? `Write a comment for ${presenter}…`
                    : "Write a comment…"
                }
                className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 resize-y outline-none"
                data-testid="comment-body"
              />
              <div className="flex items-center gap-2 mt-2">
                <input
                  value={at}
                  onChange={(e) => {
                    typedAt.current = e.target.value.trim() !== "";
                    setAt(e.target.value);
                  }}
                  placeholder="02:15"
                  title={
                    onSeek
                      ? "Optional. Pause the video to fill this in"
                      : "Optional timestamp"
                  }
                  aria-label="Point in the recording this note is about"
                  className="w-24 px-2 py-1.5 rounded-lg bg-blue-100/70 text-[#0033CC] text-xs font-mono text-center outline-none placeholder:text-[#0033CC]/60 focus:ring-1 focus:ring-[#0033CC]/30"
                  data-testid="comment-at"
                />
                {at && (
                  <button
                    type="button"
                    onClick={clearAt}
                    aria-label="Clear timestamp"
                    title="Clear timestamp"
                    className="w-6 h-6 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                    data-testid="comment-at-clear"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 px-3 py-2.5 border-t border-slate-200">
              <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                <span className="w-6 h-6 rounded-full bg-sky-100 text-sky-600 inline-flex items-center justify-center shrink-0">
                  <PaperPlaneTilt size={12} weight="fill" />
                </span>
                {presenter
                  ? `Will be sent to ${presenter} on Telegram`
                  : "No presenter on this recording — nowhere to send it"}
              </span>
              <button
                type="button"
                onClick={send}
                disabled={!body.trim() || saving}
                className="px-4 py-2 inline-flex items-center gap-2 rounded-lg bg-[#0033CC] text-white text-sm font-semibold disabled:opacity-50 hover:bg-[#0028A3]"
                data-testid="comment-send"
              >
                <PaperPlaneTilt size={16} weight="bold" />
                {saving ? "Sending…" : "Send"}
              </button>
            </div>
            {error && (
              <div
                className="text-xs text-red-600 px-3 pb-2"
                data-testid="comment-error"
              >
                {error}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 p-4 text-xs text-slate-400">
            Sign in to leave a note for the presenter.
          </div>
        )}
      </div>

      {thread === null && (
        <div className="p-5 text-xs text-slate-400">Loading comments…</div>
      )}
      {thread !== null && thread.length === 0 && (
        <div className="p-5 text-xs text-slate-400" data-testid="comment-empty">
          No comments on this recording yet.
        </div>
      )}
      {[...(thread || [])].reverse().map((c) => (
        <div
          key={c.id}
          className="px-5 py-4 border-b border-slate-100 last:border-b-0"
        >
          <Comment
            comment={c}
            me={comments?.me}
            onSeek={onSeek}
            onReply={
              canComment
                ? async (text, parentId) => {
                    await comments.create(video.id, {
                      body: text,
                      parent_id: parentId,
                    });
                    load();
                    onChanged?.();
                  }
                : null
            }
          />
        </div>
      ))}
    </div>
  );
}

const CHIP_ICON = { Replied: Checks, Sent: Check };

/**
 * One note or one reply. A top-level note is drawn plain with its delivery
 * chip; its replies share one grey box under it. "Reply" appears on every message
 * except the one the box below is already answering.
 *
 * Replies are passed in as children rather than drawn by recursing into this
 * component. The API hands over every reply in a thread as one flat list, so
 * nothing is lost, and the visual-edits babel plugin this project loads in dev
 * mode overflows its stack on any component that references itself, directly or
 * through another component.
 */
function CommentCard({ comment, nested = false, onSeek, onReply, children }) {
  const chip = DELIVERY_CHIP[comment.delivery_status] || null;
  const stamp = clockFace(comment.at_seconds);

  const content = (
    <div className="flex items-start gap-3">
      <Avatar name={comment.author_name} small={nested} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-sm font-semibold text-slate-900">
            {comment.author_name || "Unknown"}
          </span>
          <span className="text-xs text-slate-400">
            {comment.source === "Telegram" && "via Telegram · "}
            {whenLabel(comment.created_at)}
          </span>
          {!nested && chip && (
            <StatusChip
              label={chip.label}
              className={chip.className}
              icon={CHIP_ICON[comment.delivery_status]}
            />
          )}
        </div>
        <div className="flex items-start gap-2 mt-1">
          {stamp && onSeek && (
            <button
              type="button"
              onClick={() => onSeek(comment.at_seconds)}
              title={`Play from ${stamp}`}
              className="shrink-0 px-2 py-0.5 rounded-md bg-blue-50 text-[#0033CC] text-xs font-mono font-semibold hover:bg-blue-100 hover:underline"
              data-testid={`comment-seek-${comment.id}`}
            >
              {stamp}
            </button>
          )}
          {stamp && !onSeek && (
            <span className="shrink-0 px-2 py-0.5 rounded-md bg-blue-50 text-[#0033CC] text-xs font-mono font-semibold">
              {stamp}
            </span>
          )}
          <p className="min-w-0 text-sm text-slate-700 whitespace-pre-line break-words">
            {comment.reply_to_name && (
              <span
                className="mr-1.5 text-xs font-semibold text-slate-500"
                data-testid={`comment-reply-to-${comment.id}`}
              >
                ↪ {comment.reply_to_name}
              </span>
            )}
            {comment.body}
          </p>
        </div>
        {onReply && (
          <button
            type="button"
            onClick={() => onReply(comment)}
            aria-label={`Reply to ${comment.author_name || "this note"}`}
            className="mt-1 text-xs font-semibold text-[#0033CC] hover:underline"
            data-testid={`comment-reply-${comment.id}`}
          >
            Reply
          </button>
        )}
      </div>
    </div>
  );

  if (nested)
    return (
      <div className="px-3 py-2.5" data-testid={`comment-${comment.id}`}>
        {content}
      </div>
    );

  return (
    <div data-testid={`comment-${comment.id}`}>
      {content}
      {children && <div className="pl-12">{children}</div>}
    </div>
  );
}

function Comment({ comment, me, onReply, onSeek }) {
  const replies = comment.replies || [];
  const messages = [comment, ...replies];
  // The box answers the newest message by someone else unless another one was
  // picked; the message answered decides who is notified.
  const [pickedId, setPickedId] = useState(null);
  const latest =
    [...messages].reverse().find((m) => m.author_id !== me) ||
    messages[messages.length - 1];
  const target = messages.find((m) => m.id === pickedId) || latest;
  const inputRef = useRef(null);

  const pick = (m) => {
    setPickedId(m.id);
    inputRef.current?.focus();
  };
  const replyFor = (m) => (onReply && m.id !== target.id ? pick : null);
  const targetName = target.author_name || "this note";

  return (
    <CommentCard comment={comment} onSeek={onSeek} onReply={replyFor(comment)}>
      {replies.length > 0 && (
        <div className="mt-3 rounded-xl bg-slate-50 border border-slate-100 py-1">
          {replies.map((r) => (
            <CommentCard
              key={r.id}
              comment={r}
              nested
              onSeek={onSeek}
              onReply={replyFor(r)}
            />
          ))}
        </div>
      )}

      {onReply && (
        <>
          {pickedId !== null &&
            target.id !== latest.id && (
              <div className="mt-3 -mb-1 flex items-center gap-1.5 text-xs text-slate-500">
                ↪ Replying to{" "}
                <span className="font-semibold">{targetName}</span>
                <button
                  type="button"
                  onClick={() => setPickedId(null)}
                  aria-label="Reply to the latest message instead"
                  className="w-5 h-5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  ×
                </button>
              </div>
            )}
          <InlineReply
            inputRef={inputRef}
            placeholder={`Reply to ${targetName}…`}
            onSubmit={async (text) => {
              await onReply(text, target.id);
              setPickedId(null);
            }}
            inputTestId={`comment-reply-body-${comment.id}`}
            sendTestId={`comment-reply-send-${comment.id}`}
          />
        </>
      )}
    </CommentCard>
  );
}
