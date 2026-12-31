import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import WeeklyReportView from "@/components/WeeklyReportView";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;

const mondayOf = (d) => {
  const x = new Date(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  x.setHours(0, 0, 0, 0);
  return x;
};

const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/**
 * The shareable report: no sign-in, no navigation chrome, same view as /weekly.
 * Uses a bare fetch rather than the app's API client so the 401 interceptor can
 * never bounce a reader to the login page.
 */
export default function PublicWeeklyReport() {
  const [params, setParams] = useSearchParams();
  const key = params.get("k") || "";

  const weekStart = useMemo(() => {
    const w = params.get("week");
    return w ? mondayOf(new Date(`${w}T00:00:00`)) : mondayOf(new Date());
  }, [params]);

  const from = iso(weekStart);
  const to = iso(addDays(weekStart, 6));

  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  // On the same bare fetch as the report itself: no API client, so a 401 can
  // never bounce a reader to the login page. The reader is the owner and may
  // leave comments and answer Q&A (shown as "Pak Bagio").
  const { comments, qa } = useMemo(() => {
    const withKey = (extra = {}) =>
      new URLSearchParams({ ...extra, ...(key ? { k: key } : {}) }).toString();
    const read = (url) =>
      fetch(url).then((r) =>
        r.ok ? r.json() : Promise.reject(new Error("unavailable")),
      );
    return {
      comments: {
        me: null, // the owner's notes carry no author_id
        list: (presentationId) =>
          read(
            `${API}/public/presentations/${presentationId}/comments?${withKey()}`,
          ),
        counts: (week) =>
          read(
            `${API}/public/presentations/comment-counts?${withKey({ week })}`,
          ),
        create: (presentationId, body) =>
          fetch(
            `${API}/public/presentations/${presentationId}/comments?${withKey()}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            },
          ).then((r) =>
            r.ok ? r.json() : Promise.reject(new Error("unavailable")),
          ),
      },
      qa: {
        list: (presentationId) =>
          read(`${API}/public/presentations/${presentationId}/qa?${withKey()}`),
        answer: (presentationId, qaId, text) =>
          fetch(
            `${API}/public/presentations/${presentationId}/qa/${qaId}?${withKey()}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ answer: text }),
            },
          ).then((r) =>
            r.ok ? r.json() : Promise.reject(new Error("unavailable")),
          ),
      },
    };
  }, [key]);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    const qs = new URLSearchParams({ from, to, ...(key ? { k: key } : {}) });
    fetch(`${API}/public/weekly?${qs}`)
      .then(async (r) => {
        if (!r.ok)
          throw new Error(
            (await r.json().catch(() => ({}))).detail || "Report unavailable",
          );
        return r.json();
      })
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [from, to, key]);

  const openWeek = (day) => {
    const p = new URLSearchParams(params);
    p.set("week", day);
    setParams(p);
  };
  const goWeek = (delta) => openWeek(iso(addDays(weekStart, delta * 7)));

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 antialiased">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <WeeklyReportView
          from={from}
          to={to}
          data={data}
          error={error}
          onPrev={() => goWeek(-1)}
          onNext={() => goWeek(1)}
          onGoToWeek={openWeek}
          comments={comments}
          qa={qa}
        />
      </div>
    </div>
  );
}
