import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { Header } from "../components/Header";
import { ChartTooltip } from "../components/ChartTooltip";
import { getEvents, getEventStats, getRiskRegions, type RiskRegion } from "../api";
import type { EventRecord, EventStat } from "../types";

const GEO_TYPES = ["sismo", "incêndio", "cheia", "tempestade", "seca", "tsunami"];

const EventGlobe = lazy(() => import("../components/EventGlobe"));

const TYPE_COLOR: Record<string, string> = {
  sismo: "#d8a64a", cheia: "#6ea8fe", "incêndio": "#e5575b", tempestade: "#4ec5b8",
  seca: "#caa46a", desastre: "#9aa2b1", tsunami: "#6ea8fe", "vulcão": "#e5575b",
  "notícia": "#8a93a5", "alerta-corrupção": "#e5575b", "proteção-civil": "#b07cff",
};
const SEV_COLOR: Record<string, string> = { vermelho: "#e5575b", laranja: "#d8a64a", verde: "#4ec5b8" };
const WK = 7 * 864e5;
const dayLabel = (ms: number) => new Date(ms).toISOString().slice(0, 10);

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
  const [cutoff, setCutoff] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const [sel, setSel] = useState<EventRecord | null>(null);
  const [risk, setRisk] = useState<RiskRegion[]>([]);

  // Risco por região (experimental) do tipo geofísico selecionado (default: sismo).
  useEffect(() => {
    const t = GEO_TYPES.includes(type) ? type : type === "" ? "sismo" : "";
    if (!t) { setRisk([]); return; }
    let alive = true;
    getRiskRegions(t).then((r) => { if (alive) setRisk(Array.isArray(r) ? r : []); }).catch(() => { if (alive) setRisk([]); });
    return () => { alive = false; };
  }, [type]);

  function load(t = type) {
    setLoading(true);
    Promise.all([getEvents({ type: t, limit: "500" }), getEventStats()])
      .then(([e, s]) => { setEvents(e); setStats(s); })
      .finally(() => setLoading(false));
  }
  useEffect(() => { load(""); /* eslint-disable-next-line */ }, []);
  function pick(t: string) { setType(t); load(t); }

  const times = useMemo(() => events.map((e) => (e.occurredAt ? Date.parse(e.occurredAt) : NaN)).filter((n) => !isNaN(n)), [events]);
  const minT = times.length ? Math.min(...times) : 0;
  const maxT = times.length ? Math.max(...times) : 0;
  useEffect(() => { setCutoff(maxT); }, [maxT]);

  // animação temporal
  useEffect(() => {
    if (!playing) { if (timer.current) clearInterval(timer.current); return; }
    const step = Math.max(1, (maxT - minT) / 120);
    timer.current = setInterval(() => {
      setCutoff((c) => { const next = c + step; if (next >= maxT) { setPlaying(false); return maxT; } return next; });
    }, 80);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [playing, minT, maxT]);

  function togglePlay() {
    if (!playing && cutoff >= maxT) setCutoff(minT);
    setPlaying((p) => !p);
  }

  const total = stats.reduce((a, s) => a + s.count, 0);

  // timeline (30 dias) + previsão linear (7 dias)
  const fc = useMemo(() => {
    if (maxT === 0) return { data: [] as any[], next7: 0 };
    const dayMs = 864e5;
    const start = maxT - 29 * dayMs;
    const counts = new Map<string, number>();
    for (const e of events) {
      if (!e.occurredAt) continue;
      const t = Date.parse(e.occurredAt); if (isNaN(t) || t < start - dayMs) continue;
      counts.set(new Date(t).toISOString().slice(0, 10), (counts.get(new Date(t).toISOString().slice(0, 10)) ?? 0) + 1);
    }
    const hist: { ms: number; count: number }[] = [];
    for (let i = 0; i < 30; i++) { const ms = start + i * dayMs; hist.push({ ms, count: counts.get(new Date(ms).toISOString().slice(0, 10)) ?? 0 }); }
    const n = hist.length, xs = hist.map((_, i) => i), ys = hist.map((h) => h.count);
    const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
    let num = 0, den = 0; for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
    const slope = den ? num / den : 0, intercept = my - slope * mx;
    const data: any[] = hist.map((h) => ({ day: new Date(h.ms).toISOString().slice(5, 10), history: h.count, forecast: null as number | null }));
    data[data.length - 1].forecast = data[data.length - 1].history;
    let next7 = 0;
    for (let k = 1; k <= 7; k++) { const v = Math.max(0, Math.round(intercept + slope * (n - 1 + k))); next7 += v; data.push({ day: new Date(maxT + k * dayMs).toISOString().slice(5, 10), history: null, forecast: v }); }
    return { data, next7 };
  }, [events, maxT]);

  // tendências: 7 dias vs 7 dias anteriores
  const trends = useMemo(() => {
    const cur = new Map<string, number>(), prev = new Map<string, number>();
    for (const e of events) {
      const t = e.occurredAt ? Date.parse(e.occurredAt) : NaN; if (isNaN(t)) continue;
      if (t > maxT - WK) cur.set(e.type, (cur.get(e.type) ?? 0) + 1);
      else if (t > maxT - 2 * WK) prev.set(e.type, (prev.get(e.type) ?? 0) + 1);
    }
    const types = new Set([...cur.keys(), ...prev.keys()]);
    return [...types].map((ty) => {
      const c = cur.get(ty) ?? 0, p = prev.get(ty) ?? 0;
      const pct = p ? Math.round((c / p - 1) * 100) : c ? 100 : 0;
      return { type: ty, cur: c, prev: p, pct, dir: c > p ? "up" : c < p ? "down" : "flat" };
    }).filter((t) => t.cur + t.prev >= 2).sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
  }, [events, maxT]);

  const spiking = useMemo(() => trends.filter((t) => t.dir === "up" && t.cur >= 3 && t.pct >= 50), [trends]);

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${total} eventos`}</span>} />
      <div className="mx-auto max-w-6xl px-6 py-8 lg:px-8">
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Painel de situação</h1>
          <p className="mt-1 text-sm text-muted">Globo, tempo e eventos de fontes públicas — <span className="text-gold">tempo real + histórico</span>.</p>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Chip label={`Todos (${total})`} active={type === ""} color="#9aa2b1" onClick={() => pick("")} />
          {stats.map((s) => (
            <Chip key={s.type} label={`${s.type} (${s.count})`} active={type === s.type} color={TYPE_COLOR[s.type] ?? "#9aa2b1"} onClick={() => pick(s.type)} />
          ))}
        </div>

        {/* Tendências */}
        {trends.length > 0 && (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {trends.slice(0, 4).map((t) => (
              <div key={t.type} className="rounded-xl border border-line bg-surface/70 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-faint">{t.type}</span>
                  <span className="font-mono text-sm tnum" style={{ color: t.dir === "up" ? "#e5575b" : t.dir === "down" ? "#4ec5b8" : "#9aa2b1" }}>
                    {t.dir === "up" ? "▲" : t.dir === "down" ? "▼" : "—"} {t.pct > 0 ? "+" : ""}{t.pct}%
                  </span>
                </div>
                <div className="mt-1 font-mono text-lg text-text tnum">{t.cur}<span className="text-xs text-faint"> / 7 dias</span></div>
              </div>
            ))}
          </div>
        )}

        {/* Prevenção: tendências a disparar */}
        {spiking.length > 0 && (
          <div className="mt-4 rounded-xl border border-flag/40 bg-flag-soft/40 px-4 py-3">
            <span className="text-[11px] uppercase tracking-wider text-flag">⚠ Prevenção — a disparar</span>
            <span className="ml-2 text-sm text-text">
              {spiking.map((s) => `${s.type} +${s.pct}%`).join(" · ")} nos últimos 7 dias. Vigiar.
            </span>
          </div>
        )}

        {/* Risco por região (experimental) — frequência + recência + severidade por zona */}
        {risk.length > 0 && (
          <div className="mt-4 rounded-xl border border-line bg-surface/70 p-4">
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h3 className="text-[11px] uppercase tracking-wider text-faint">Risco por região · {GEO_TYPES.includes(type) ? type : "sismo"} (experimental)</h3>
              <span className="text-[10px] text-faint">score = frequência + recência + severidade · recentes/total</span>
            </div>
            <div className="space-y-1.5">
              {risk.slice(0, 8).map((r) => (
                <div key={r.region} className="flex items-center gap-2">
                  <span className="w-44 shrink-0 truncate text-xs text-muted" title={r.region}>{r.region}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-ink-2">
                    <span className="block h-full rounded-full" style={{ width: `${Math.max(2, r.score)}%`, background: r.score >= 70 ? "#e5575b" : r.score >= 40 ? "#d8a64a" : "#4ec5b8" }} />
                  </span>
                  <span className="w-8 shrink-0 text-right font-mono text-[11px] text-text tnum">{r.score}</span>
                  <span className="w-14 shrink-0 text-right font-mono text-[10px] text-faint tnum">{r.recentCount}/{r.count}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Globo 3D */}
        <div className="relative mt-5 overflow-hidden rounded-xl border border-line" style={{ height: "58vh", minHeight: 380 }}>
          <Suspense fallback={<div className="flex h-full items-center justify-center text-sm text-muted">A carregar globo 3D…</div>}>
            {!loading && maxT > 0 && <EventGlobe events={events} cutoff={cutoff} selectedId={sel?.id ?? null} onPointClick={setSel} />}
          </Suspense>
          {!loading && (
            <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-full border border-line bg-ink/70 px-3 py-1 text-[11px] text-faint backdrop-blur">
              Clica num ponto para detalhe + ligações
            </div>
          )}
          {sel && (
            <div className="absolute right-3 top-3 z-10 w-72 rounded-xl border border-line bg-surface/95 p-4 backdrop-blur rise">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider" style={{ borderColor: (TYPE_COLOR[sel.type] ?? "#9aa2b1") + "66", color: TYPE_COLOR[sel.type] ?? "#9aa2b1" }}>{sel.type}</span>
                <button onClick={() => setSel(null)} className="text-faint transition hover:text-text">✕</button>
              </div>
              <h3 className="font-display text-sm font-semibold leading-snug text-text">{sel.title}</h3>
              <div className="mt-1 font-mono text-[11px] text-faint tnum">{when(sel.occurredAt)}{sel.region ? ` · ${sel.region}` : ""}</div>
              {sel.severity && <div className="mt-1 text-[11px]" style={{ color: SEV_COLOR[sel.severity] ?? "#9aa2b1" }}>severidade: {sel.severity}</div>}
              {sel.description && <p className="mt-2 line-clamp-4 text-xs text-muted">{sel.description}</p>}
              {sel.url && <a href={sel.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs text-gold underline-offset-2 hover:underline">abrir fonte →</a>}
              <div className="mt-2 border-t border-line-soft pt-2 text-[10px] text-faint">Arcos ligam outros «{sel.type}» próximos no tempo.</div>
            </div>
          )}
        </div>

        {/* Controlo de tempo */}
        {maxT > minT && (
          <div className="mt-2 flex items-center gap-3 rounded-xl border border-line bg-surface/70 px-4 py-2">
            <button onClick={togglePlay} className="rounded-md bg-gold px-3 py-1 text-sm font-semibold text-ink transition hover:brightness-110">
              {playing ? "❚❚" : "▶"}
            </button>
            <input type="range" min={minT} max={maxT} value={cutoff} step={Math.max(1, (maxT - minT) / 500)}
              onChange={(e) => { setPlaying(false); setCutoff(Number(e.target.value)); }} className="flex-1 accent-[#d8a64a]" />
            <span className="w-24 shrink-0 text-right font-mono text-xs text-faint tnum">{cutoff ? dayLabel(cutoff) : "—"}</span>
          </div>
        )}

        {/* Timeline + previsão */}
        <div className="mt-4 rounded-xl border border-line bg-surface/70 p-4">
          <div className="mb-3 flex items-baseline justify-between">
            <h3 className="text-[11px] uppercase tracking-wider text-faint">Eventos por dia + previsão</h3>
            <span className="text-xs text-muted">previsão 7 dias: <span className="font-mono text-teal tnum">~{fc.next7}</span> eventos</span>
          </div>
          <div style={{ width: "100%", height: 140 }}>
            <ResponsiveContainer>
              <ComposedChart data={fc.data} margin={{ top: 4, right: 8, left: -20, bottom: 0 }}>
                <XAxis dataKey="day" tick={{ fill: "#5f6675", fontSize: 10 }} tickLine={false} axisLine={{ stroke: "#262c38" }} interval="preserveStartEnd" />
                <YAxis tick={{ fill: "#5f6675", fontSize: 10 }} tickLine={false} axisLine={false} allowDecimals={false} width={32} />
                <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }} content={<ChartTooltip />} />
                <Bar dataKey="history" fill="#d8a64a" radius={[2, 2, 0, 0]} maxBarSize={16} name="histórico" />
                <Line dataKey="forecast" stroke="#4ec5b8" strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls name="previsão" />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Lista */}
        <div className="mt-4 rounded-xl border border-line bg-surface/70 px-5">
          {loading ? <p className="py-8 text-sm text-muted">A carregar eventos…</p>
            : events.length === 0 ? <p className="py-8 text-sm text-muted">Sem eventos.</p>
              : events.slice(0, 80).map((e) => <EventRow key={e.id} e={e} />)}
        </div>
      </div>
    </div>
  );
}
