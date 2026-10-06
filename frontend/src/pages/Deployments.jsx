import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { fetchBacklog, fetchProjects, updateBacklogItem } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Rocket, Package } from "@phosphor-icons/react";

/**
 * Release planning without a releases table: items that share a ReleaseCode are
 * one release. Enough to answer "what goes out on the 9th" — it deliberately
 * does not model a deploy history (one item redeployed Dev → UAT → Prod would
 * need a proper event table).
 */
const ENVIRONMENTS = ["Dev", "UAT", "Production"];
const DEPLOY_STATUSES = ["Not Ready", "Ready", "Deployed", "Rolled Back"];

const STATUS_TONE = {
  "Not Ready": "bg-slate-100 text-slate-600 border-slate-200",
  Ready: "bg-blue-50 text-blue-700 border-blue-200",
  Deployed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Rolled Back": "bg-red-50 text-red-700 border-red-200",
};

export default function Deployments() {
  const [items, setItems] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draftCode, setDraftCode] = useState("");
  const [selected, setSelected] = useState(() => new Set());

  const load = () => {
    setLoading(true);
    Promise.all([fetchBacklog(), fetchProjects()])
      .then(([b, p]) => {
        setItems(b);
        setProjects(p);
      })
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const projectMap = useMemo(
    () => Object.fromEntries(projects.map((p) => [p.id, p])),
    [projects],
  );

  // One group per release code, plus everything not yet assigned to one.
  const releases = useMemo(() => {
    const map = new Map();
    items.forEach((i) => {
      if (!i.release_code) return;
      if (!map.has(i.release_code)) map.set(i.release_code, { code: i.release_code, items: [] });
      map.get(i.release_code).items.push(i);
    });
    return [...map.values()]
      .map((r) => ({
        ...r,
        deployed: r.items.filter((i) => i.deployment_status === "Deployed").length,
        ready: r.items.filter((i) => i.deployment_status === "Ready").length,
        date: r.items.map((i) => i.deployment_date).filter(Boolean).sort()[0] || null,
      }))
      .sort((a, b) => b.code.localeCompare(a.code));
  }, [items]);

  // Candidates: finished work that has not been put in a release yet.
  const unassigned = useMemo(
    () => items.filter((i) => !i.release_code && (i.status === "Done" || i.status === "In Review")),
    [items],
  );

  const patch = async (item, changes) => {
    const previous = items;
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, ...changes } : i)));
    try {
      const updated = await updateBacklogItem(item.id, changes);
      setItems((prev) => prev.map((i) => (i.id === item.id ? updated : i)));
    } catch (e) {
      setItems(previous);
      toast.error(e?.response?.data?.detail || "Could not save");
    }
  };

  const assignSelected = async () => {
    const code = draftCode.trim();
    if (!code) return toast.error("Give the release a code, e.g. REL-2026-10-09");
    if (selected.size === 0) return toast.error("Pick at least one item");
    const chosen = items.filter((i) => selected.has(i.id));
    try {
      await Promise.all(
        chosen.map((i) =>
          updateBacklogItem(i.id, {
            release_code: code,
            deployment_status: i.deployment_status || "Not Ready",
          }),
        ),
      );
      toast.success(`${chosen.length} item(s) added to ${code}`);
      setSelected(new Set());
      setDraftCode("");
      load();
    } catch {
      toast.error("Could not build the release");
    }
  };

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  return (
    <div className="space-y-4" data-testid="deployments-page">
      {/* Build a release out of delivered work */}
      <div className="bg-white border border-slate-200 rounded-sm p-4" data-testid="release-builder">
        <div className="flex items-center gap-3 flex-wrap">
          <Package size={16} className="text-slate-400" />
          <span className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
            New release
          </span>
          <Input
            value={draftCode}
            placeholder="REL-2026-10-09"
            onChange={(e) => setDraftCode(e.target.value)}
            className="rounded-sm h-9 w-56 font-mono text-xs"
            data-testid="release-code-input"
          />
          <Button
            onClick={assignSelected}
            disabled={selected.size === 0 || !draftCode.trim()}
            className="rounded-sm h-9 text-xs bg-[#0033CC] hover:bg-[#0028A3]"
            data-testid="release-assign"
          >
            Add {selected.size || ""} selected
          </Button>
          <span className="ml-auto text-[10px] font-mono uppercase tracking-widest text-slate-500">
            {unassigned.length} delivered item(s) not in a release
          </span>
        </div>

        {unassigned.length > 0 && (
          <div className="mt-3 border border-slate-200 rounded-sm divide-y divide-slate-100 max-h-56 overflow-y-auto">
            {unassigned.map((i) => (
              <label
                key={i.id}
                className="px-3 py-1.5 flex items-center gap-2 text-sm hover:bg-slate-50 cursor-pointer"
                data-testid={`release-candidate-${i.id}`}
              >
                <input
                  type="checkbox"
                  checked={selected.has(i.id)}
                  onChange={() => toggle(i.id)}
                  className="rounded-sm"
                />
                <span className="font-mono text-[10px] text-slate-500 w-20">{i.wb_ref}</span>
                {projectMap[i.project_id] && (
                  <span
                    className="px-1.5 py-0.5 rounded-sm text-[9px] font-bold text-white font-mono"
                    style={{ backgroundColor: projectMap[i.project_id].color || "#64748B" }}
                  >
                    {projectMap[i.project_id].code}
                  </span>
                )}
                <span className="flex-1 truncate text-slate-800">{i.title}</span>
                <span className="text-[10px] font-mono text-slate-400">{i.status}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-sm p-8 text-center text-sm text-slate-400">
          Loading…
        </div>
      ) : releases.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-sm p-8 text-center text-sm text-slate-400">
          No releases yet. Tick delivered items above and give them a release code.
        </div>
      ) : (
        releases.map((r) => (
          <div
            key={r.code}
            className="bg-white border border-slate-200 rounded-sm overflow-hidden"
            data-testid={`release-${r.code}`}
          >
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center gap-3 flex-wrap">
              <Rocket size={14} className="text-slate-400" />
              <span className="font-display font-bold text-sm text-slate-900 font-mono">
                {r.code}
              </span>
              <span className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
                {r.items.length} items · {r.deployed} deployed · {r.ready} ready
              </span>
              {r.date && (
                <span className="text-xs text-slate-500">{String(r.date).slice(0, 10)}</span>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {r.items.map((i) => (
                <div
                  key={i.id}
                  className="px-4 py-2 flex items-center gap-3 text-sm flex-wrap"
                  data-testid={`release-item-${i.id}`}
                >
                  <span className="font-mono text-[10px] text-slate-500 w-20">{i.wb_ref}</span>
                  {projectMap[i.project_id] && (
                    <span
                      className="px-1.5 py-0.5 rounded-sm text-[9px] font-bold text-white font-mono"
                      style={{ backgroundColor: projectMap[i.project_id].color || "#64748B" }}
                    >
                      {projectMap[i.project_id].code}
                    </span>
                  )}
                  <span className="flex-1 truncate text-slate-800 min-w-[12rem]">{i.title}</span>

                  <select
                    value={i.deployment_environment || ""}
                    onChange={(e) => patch(i, { deployment_environment: e.target.value || null })}
                    className="rounded-sm h-7 text-[11px] border border-slate-200 bg-white px-1.5"
                    data-testid={`release-env-${i.id}`}
                  >
                    <option value="">— env —</option>
                    {ENVIRONMENTS.map((e) => (
                      <option key={e} value={e}>
                        {e}
                      </option>
                    ))}
                  </select>

                  <select
                    value={i.deployment_status || "Not Ready"}
                    onChange={(e) => patch(i, { deployment_status: e.target.value })}
                    className={`rounded-sm h-7 text-[11px] border px-1.5 font-semibold ${
                      STATUS_TONE[i.deployment_status] || STATUS_TONE["Not Ready"]
                    }`}
                    data-testid={`release-status-${i.id}`}
                  >
                    {DEPLOY_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>

                  <Input
                    type="date"
                    value={(i.deployment_date || "").slice(0, 10)}
                    onChange={(e) =>
                      patch(i, { deployment_date: e.target.value ? `${e.target.value}T00:00:00` : null })
                    }
                    className="rounded-sm h-7 w-36 font-mono text-[11px]"
                    data-testid={`release-date-${i.id}`}
                  />

                  <button
                    type="button"
                    onClick={() => patch(i, { release_code: null })}
                    className="text-[10px] text-slate-400 hover:text-red-600"
                    title="Remove from this release"
                  >
                    remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
