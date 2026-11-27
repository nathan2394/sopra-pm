import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CaretDown, CaretUp } from "@phosphor-icons/react";
import { QA_KATEGORI, QA_RETEST_STATUSES } from "@/lib/constants";
import { agingBuckets, turnCounts, weeklyTrend } from "@/lib/qaScore";

const KATEGORI_COLOR = {
  Kosmetik: "#94a3b8",
  Minor: "#3b82f6",
  Mayor: "#f59e0b",
  Fatal: "#ef4444",
  Usulan: "#a78bfa",
  Data: "#14b8a6",
};
const RETEST_COLOR = {
  OK: "#22c55e",
  NOK: "#ef4444",
  "Blm Retest": "#94a3b8",
  Confirm: "#3b82f6",
  "Diluar Lingkup": "#cbd5e1",
};
const TURNS = [
  { key: "dev", label: "Menunggu Dev", cls: "border-blue-200 bg-blue-50 text-blue-700" },
  { key: "dev-working", label: "Dev mengerjakan", cls: "border-orange-200 bg-orange-50 text-orange-700" },
  { key: "retest", label: "Menunggu Retest QA", cls: "border-amber-200 bg-amber-50 text-amber-700" },
  { key: "reopened", label: "Reopened", cls: "border-red-200 bg-red-50 text-red-700" },
];

function Card({ title, children, className = "" }) {
  return (
    <div className={`rounded-xl border border-slate-200 bg-white p-3 ${className}`}>
      <div className="mb-2 text-xs font-semibold text-slate-600">{title}</div>
      {children}
    </div>
  );
}

/**
 * Charts over the temuan of the current log. Every segment is a filter: clicking
 * it narrows the table below, clicking it again clears it. Nothing here touches
 * the API — it is all computed from the findings already loaded.
 */
export default function QaDashboard({ findings, filters, onFilter }) {
  const [open, setOpen] = useState(true);

  const byKategori = useMemo(
    () =>
      QA_KATEGORI.map((name) => ({
        name,
        value: findings.filter((f) => f.kategori === name).length,
      })).filter((item) => item.value > 0),
    [findings],
  );
  const byRetest = useMemo(
    () =>
      QA_RETEST_STATUSES.map((name) => ({
        name,
        value: findings.filter((f) => f.retest_status === name).length,
      })),
    [findings],
  );
  const turns = useMemo(() => turnCounts(findings), [findings]);
  const trend = useMemo(() => weeklyTrend(findings), [findings]);
  const aging = useMemo(() => agingBuckets(findings), [findings]);

  const toggle = (key, value) => onFilter(key, filters[key] === value ? "" : value);
  const toggleRetest = (name) => {
    const only = filters.retest.length === 1 && filters.retest[0] === name;
    onFilter("retest", only ? [] : [name]);
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50/60" data-testid="qa-dashboard">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-semibold text-slate-800"
        aria-expanded={open}
      >
        Dashboard Temuan
        {open ? <CaretUp size={15} /> : <CaretDown size={15} />}
      </button>
      {open && (
        <div className="space-y-3 px-4 pb-4">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            {TURNS.map((turn) => {
              const active = filters.turn === turn.key;
              return (
                <button
                  key={turn.key}
                  type="button"
                  onClick={() => toggle("turn", turn.key)}
                  data-testid={`qa-turn-${turn.key}`}
                  className={`rounded-xl border px-3 py-2 text-left ${turn.cls} ${
                    active ? "ring-2 ring-blue-500" : ""
                  }`}
                >
                  <div className="text-2xl font-semibold tabular-nums">{turns[turn.key] || 0}</div>
                  <div className="text-xs font-medium">{turn.label}</div>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <Card title="Per Kategori">
              {byKategori.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-400">Belum ada data.</p>
              ) : (
                <ResponsiveContainer width="100%" height={190}>
                  <PieChart>
                    <Pie
                      data={byKategori}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={42}
                      outerRadius={72}
                      paddingAngle={2}
                      onClick={(item) => toggle("kategori", item.name)}
                      cursor="pointer"
                    >
                      {byKategori.map((item) => (
                        <Cell
                          key={item.name}
                          fill={KATEGORI_COLOR[item.name]}
                          stroke={filters.kategori === item.name ? "#1d4ed8" : "#fff"}
                          strokeWidth={filters.kategori === item.name ? 3 : 1}
                        />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </Card>

            <Card title="Per Status Retest">
              <ResponsiveContainer width="100%" height={190}>
                <BarChart data={byRetest} layout="vertical" margin={{ left: 10, right: 16 }}>
                  <XAxis type="number" allowDecimals={false} hide />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={90}
                    tick={{ fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip cursor={{ fill: "#f1f5f9" }} />
                  <Bar
                    dataKey="value"
                    radius={4}
                    cursor="pointer"
                    label={{ position: "right", fontSize: 11 }}
                    onClick={(item) => toggleRetest(item.name)}
                  >
                    {byRetest.map((item) => (
                      <Cell
                        key={item.name}
                        fill={RETEST_COLOR[item.name]}
                        stroke={filters.retest.includes(item.name) ? "#1d4ed8" : "none"}
                        strokeWidth={2}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>

            <Card title="Umur Temuan Terbuka (NOK / Blm Retest)">
              <ResponsiveContainer width="100%" height={190}>
                <BarChart data={aging} margin={{ top: 16, right: 8 }}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} width={24} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: "#f1f5f9" }} />
                  <Bar
                    dataKey="count"
                    name="Temuan"
                    radius={4}
                    cursor="pointer"
                    label={{ position: "top", fontSize: 11 }}
                    onClick={(item) => toggle("age", item.key)}
                  >
                    {aging.map((item) => (
                      <Cell
                        key={item.key}
                        fill={item.key === "8+" ? "#ef4444" : item.key === "4-7" ? "#f59e0b" : "#3b82f6"}
                        stroke={filters.age === item.key ? "#1d4ed8" : "none"}
                        strokeWidth={2}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Card>
          </div>

          <Card title="Tren Mingguan — Dibuka vs Selesai (8 minggu)">
            <ResponsiveContainer width="100%" height={170}>
              <LineChart data={trend} margin={{ top: 8, right: 16 }}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} width={24} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="dibuka" name="Dibuka" stroke="#ef4444" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="selesai" name="Selesai" stroke="#22c55e" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </Card>
        </div>
      )}
    </section>
  );
}
