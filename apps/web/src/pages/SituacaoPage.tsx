import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Header } from "../components/Header";
import { ChartTooltip } from "../components/ChartTooltip";
import { getEvents, getEventStats } from "../api";
import type { EventRecord, EventStat } from "../types";

const EventMap = lazy(() => import("../components/EventMap"));

const TYPE_COLOR: Record<string, string> = {
  sismo: "#d8a64a", cheia: "#6ea8fe", "incêndio": "#e5575b", tempestade: "#4ec5b8",
  seca: "#caa46a", desastre: "#9aa2b1", tsunami: "#6ea8fe", "vulcão": "#e5575b",
  "notícia": "#8a93a5", "alerta-corrupção": "#e5575b",
};
const SEV_COLOR: Record<string, string> = { vermelho: "#e5575b", laranja: "#d8a64a", verde: "#4ec5b8" };

function when(iso: string | null) {
  if (!iso) return "—";
  const [date, time] = iso.replace("T", " ").slice(0, 16).split(" ");
  const [y, m, day] = (date ?? "").split("-");
  return `${day}/${m}/${y}${time ? " · " + time : ""}`;
}

function EventRow({ e }: { e: EventRecord }) {
  const color = TYPE_COLOR[e.type] ?? "#9aa2b1";
  const sev = e.severity ? SEV_COLOR[e.severity] : null;
  return (
    <div className="flex items-start gap-3 border-b border-line-soft py-2.5 last:border-0">
      <span className="mt-1 inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: sev ?? color }} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider" style={{ borderColor: color + "66", color }}>{e.type}</span>
          <span className="text-sm text-text">{e.title}</span>
        </div>
        {e.description && <p className="mt-0.5 line-clamp-1 text-xs text-muted">{e.description}</p>}
      </div>
      <div className="shrink-0 text-right">
        <div className="font-mono text-xs text-faint tnum">{when(e.occurredAt)}</div>
        {e.region && <div className="text-[11px] text-faint">{e.region}</div>}
      </div>
    </div>
  );
}

function Chip({ label, active, color, onClick }: { label: string; active: boolean; color: string; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs transition ${active ? "text-ink" : "text-muted hover:text-text"}`}
      style={active ? { background: color, borderColor: color } : { borderColor: "#262c38" }}>
      {label}
    </button>
  );
}

export function SituacaoPage() {
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [stats, setStats] = useState<EventStat[]>([]);
  const [type, setType] = useState("");
  const [loading, setLoading] = useState(true);

  function load(t = type) {
    setLoading(true);
    Promise.all([getEvents({ type: t, limit: "500" }), getEventStats()])
      .then(([e, s]) => { setEvents(e); setStats(s); })
      .finally(() => setLoading(false));
  }
  useEffect(() => { load(""); /* eslint-disable-next-line */ }, []);
  function pick(t: string) { setType(t); load(t); }

  const total = stats.reduce((a, s) => a + s.count, 0);
  const geoCount = events.filter((e) => e.lat != null && e.lng != null).length;

  const timeline = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of events) { if (!e.occurredAt) continue; const d = e.occurredAt.slice(0, 10); m.set(d, (m.get(d) ?? 0) + 1); }
    return [...m.entries()].sort().slice(-30).map(([day, count]) => ({ day: day.slice(5), count }));
  }, [events]);

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${total} eventos`}</span>} />
      <div className="mx-auto max-w-6xl px-6 py-8 lg:px-8">
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Painel de situação</h1>
          <p className="mt-1 text-sm text-muted">
            Mapa, tempo e eventos de fontes públicas — <span className="text-gold">tempo real + histórico</span>.
          </p>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Chip label={`Todos (${total})`} active={type === ""} color="#9aa2b1" onClick={() => pick("")} />
          {stats.map((s) => (
            <Chip key={s.type} label={`${s.type} (${s.count})`} active={type === s.type} color={TYPE_COLOR[s.type] ?? "#9aa2b1"} onClick={() => pick(s.type)} />
          ))}
        </div>

        {/* Mapa */}
        <div className="mt-5 overflow-hidden rounded-xl border border-line" style={{ height: "55vh", minHeight: 360 }}>
          <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted">A carregar mapa…</div>}>
            {!loading && <EventMap events={events} />}
          </Suspense>
        </div>
        <div className="mt-1 text-right text-[11px] text-faint">{geoCount} eventos geolocalizados no mapa</div>

        {/* Timeline */}
        <div className="mt-4 rounded-xl border border-line bg-surface/70 p-4">
          <h3 className="mb-3 text-[11px] uppercase tracking-wider text-faint">Eventos por dia</h3>
          <div style={{ width: "100%", height: 140 }}>
            <ResponsiveContainer>
              <BarChart data={timeline} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                <XAxis dataKey="day" tick={{ fill: "#5f6675", fontSize: 10 }} tickLine={false} axisLine={{ stroke: "#262c38" }} interval="preserveStartEnd" />
                <YAxis tick={{ fill: "#5f6675", fontSize: 10 }} tickLine={false} axisLine={false} allowDecimals={false} width={32} />
                <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }} content={<ChartTooltip />} />
                <Bar dataKey="count" fill="#d8a64a" radius={[2, 2, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Lista */}
        <div className="mt-4 rounded-xl border border-line bg-surface/70 px-5">
          {loading ? (
            <p className="py-8 text-sm text-muted">A carregar eventos…</p>
          ) : events.length === 0 ? (
            <p className="py-8 text-sm text-muted">Sem eventos.</p>
          ) : (
            events.slice(0, 80).map((e) => <EventRow key={e.id} e={e} />)
          )}
        </div>
      </div>
    </div>
  );
}
