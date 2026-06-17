/**
 * HistoricoPage — Máquina do Tempo (/historico)
 *
 * Cruzamento de: poder político + catástrofes + notícias para qualquer época.
 * Cobre 1755 (terramoto de Lisboa) até 2026.
 *
 * Endpoints consumidos (todos degradam graciosamente se a API não responder):
 *   /power/at?date=          → painel "Quem governava" (PowerBar)
 *   /power/governments       → faixa de governos (timeline horizontal)
 *   /power/timeline?from=&to=→ eventos políticos na linha do tempo
 *   /hazards/historic        → catástrofes históricas (HazardHeatStrip)
 *   /hazards/trend?type=     → tendência de ocorrências por ano
 *   /hazards/ranking?type=   → ranking regional
 *   /news/themes             → distribuição de temas noticiosos
 *   /news?theme=&limit=      → lista de notícias
 */

import { useEffect, useState, useCallback, useMemo } from "react";
import { useLazySection } from "../hooks/useLazySection";
import { PageHead } from "../components/system/Panel";
import { TimeScrubber } from "../components/TimeScrubber";
import { PowerBar } from "../components/PowerBar";
import type { PowerAtResponse } from "../components/PowerBar";
import { HazardHeatStrip } from "../components/HazardHeatStrip";
import type { HazardEvent, HazardTrendPoint, HazardRankItem } from "../components/HazardHeatStrip";
import { Skeleton } from "../components/Skeleton";

const BASE = "/api";

// ─── Tipos locais ─────────────────────────────────────────────────────────────

interface GovernmentRecord {
  id: string;
  number: number;
  name: string;
  pm: string;
  parties: string[];
  startDate: string;
  endDate: string | null;
  contractCount: number;
  totalSpending: number;
  signalCount: number;
}

interface TimelineEvent {
  date: string;
  kind: "government" | "election" | "event" | "signal";
  title: string;
  type?: string;
  severity?: string;
}

interface NewsTheme {
  theme: string;
  count: number;
}

interface NewsItem {
  id: string;
  source: string;
  title: string;
  description: string | null;
  url: string | null;
  occurredAt: string | null;
  theme: string[];
}

// ─── Cores ────────────────────────────────────────────────────────────────────

const PARTY_COLOR: Record<string, string> = {
  PS: "#e5575b",
  PSD: "#d8a64a",
  "PPD/PSD": "#d8a64a",
  PPD: "#d8a64a",
  CDS: "#6ea8fe",
  "CDS-PP": "#6ea8fe",
  PCP: "#e5575b",
  BE: "#b07cff",
  PAN: "#4ec5b8",
  IL: "#7c9cff",
  CH: "#6ea8fe",
  AD: "#d8a64a",
};

function govColor(parties: string[]): string {
  if (!parties.length) return "#9aa2b1";
  return PARTY_COLOR[parties[0]] ?? "#9aa2b1";
}

const KIND_COLOR: Record<string, string> = {
  government: "#d8a64a",
  election: "#4ec5b8",
  event: "#9aa2b1",
  signal: "#e5575b",
};

// ─── Helper fetch com degradação graciosamente ─────────────────────────────

async function apiFetch<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${BASE}${path}`);
    if (!r.ok) return null;
    return await r.json() as T;
  } catch {
    return null;
  }
}

// ─── Faixa de governos ────────────────────────────────────────────────────────

function GovTimeline({
  govs,
  year,
  onSelectYear,
}: {
  govs: GovernmentRecord[];
  year: number;
  onSelectYear: (y: number) => void;
}) {
  if (!govs.length) return null;

  const allYears = govs.flatMap((g) => [
    parseInt(g.startDate?.slice(0, 4) ?? "1976", 10),
    parseInt(g.endDate?.slice(0, 4) ?? "2026", 10),
  ]);
  const minY = Math.min(...allYears, 1976);
  const maxY = Math.max(...allYears, 2026);
  const span = maxY - minY || 1;

  return (
    <div className="card p-5">
      <div className="text-[11px] uppercase tracking-wider text-faint mb-3">Faixa de governos (clica para mudar o ano)</div>
      <div className="relative h-9 w-full overflow-hidden rounded">
        {govs.map((g) => {
          const sy = parseInt(g.startDate?.slice(0, 4) ?? "1976", 10);
          const ey = parseInt(g.endDate?.slice(0, 4) ?? "2026", 10);
          const left = ((sy - minY) / span) * 100;
          const width = Math.max(0.5, ((ey - sy) / span) * 100);
          const color = govColor(g.parties);
          const active = year >= sy && year <= ey;
          return (
            <button
              key={g.id}
              title={`${g.number}º Gov — ${g.pm} (${g.parties.join(", ")})\n${g.startDate?.slice(0, 10)} → ${g.endDate?.slice(0, 10) ?? "presente"}`}
              onClick={() => onSelectYear(Math.max(sy, Math.min(ey, year >= sy && year <= ey ? year : sy)))}
              className="absolute top-0 h-full border-r border-ink/30 transition-opacity"
              style={{
                left: `${left}%`,
                width: `${width}%`,
                background: color + (active ? "cc" : "55"),
                outline: active ? `2px solid ${color}` : "none",
                outlineOffset: 1,
                zIndex: active ? 2 : 1,
              }}
            />
          );
        })}
        {/* Marcador do ano atual */}
        <div
          className="pointer-events-none absolute top-0 z-10 w-0.5 h-full bg-white/60"
          style={{ left: `${((year - minY) / span) * 100}%` }}
        />
      </div>
      {/* Legenda */}
      <div className="mt-2 flex flex-wrap gap-3">
        {Array.from(new Set(govs.flatMap((g) => g.parties.slice(0, 1)))).slice(0, 6).map((p) => (
          <span key={p} className="flex items-center gap-1 text-[10px] text-faint">
            <span className="h-2 w-2 rounded-sm" style={{ background: govColor([p]) }} />
            {p}
          </span>
        ))}
      </div>
    </div>
  );
}

// ─── Timeline de eventos políticos ───────────────────────────────────────────

function PoliticalTimeline({ events }: { events: TimelineEvent[] }) {
  if (!events.length) return null;
  return (
    <div className="card px-5 py-4">
      <div className="text-[11px] uppercase tracking-wider text-faint mb-3">Linha do tempo política</div>
      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
        {events.map((ev, i) => {
          const color = KIND_COLOR[ev.kind] ?? "#9aa2b1";
          return (
            <div key={i} className="flex items-start gap-2.5 text-xs">
              <span
                className="mt-1 h-2 w-2 shrink-0 rounded-full"
                style={{ background: color }}
              />
              <span className="font-mono text-[10px] text-faint w-20 shrink-0">
                {ev.date.slice(0, 10)}
              </span>
              <span
                className="rounded border px-1 py-0.5 text-[9px] uppercase tracking-wider shrink-0"
                style={{ borderColor: color + "55", color }}
              >
                {ev.kind}
              </span>
              <span className="text-text leading-snug">{ev.title}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Notícias / temas ─────────────────────────────────────────────────────────

function NewsPanel({
  themes,
  news,
  selectedTheme,
  onTheme,
  loadingThemes,
  loadingNews,
}: {
  themes: NewsTheme[];
  news: NewsItem[];
  selectedTheme: string;
  onTheme: (t: string) => void;
  loadingThemes: boolean;
  loadingNews: boolean;
}) {
  const maxCount = themes[0]?.count ?? 1;

  return (
    <div className="card p-5 space-y-4">
      <div className="text-[11px] uppercase tracking-wider text-faint">Notícias &amp; temas</div>

      {/* Distribuição de temas */}
      <div>
        <div className="text-[10px] uppercase tracking-wider text-faint mb-2">
          Distribuição por tema — clica para filtrar
        </div>
        {loadingThemes ? (
          // Esqueleto com a forma das barras de tema (label + barra + contagem)
          <div className="space-y-1.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex w-full items-center gap-2">
                <Skeleton className="h-2.5 w-32 shrink-0" />
                <Skeleton className="h-1.5 flex-1" />
                <Skeleton className="h-2.5 w-10 shrink-0" />
              </div>
            ))}
          </div>
        ) : themes.length === 0 ? (
          <p className="text-xs text-muted">Sem temas disponíveis.</p>
        ) : (
          <div className="space-y-1.5">
            {themes.slice(0, 8).map((t) => {
              const active = selectedTheme === t.theme;
              return (
                <button
                  key={t.theme}
                  onClick={() => onTheme(active ? "" : t.theme)}
                  className="flex w-full items-center gap-2 text-left"
                >
                  <span className={`w-32 shrink-0 truncate text-[11px] ${active ? "text-text" : "text-muted"}`}>
                    {t.theme}
                  </span>
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-2">
                    <span
                      className="block h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(3, (t.count / maxCount) * 100)}%`,
                        background: active ? "#d8a64a" : "#5f6675",
                        opacity: active || !selectedTheme ? 1 : 0.4,
                      }}
                    />
                  </span>
                  <span className="w-10 shrink-0 text-right font-mono text-[10px] text-faint tnum">{t.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Lista de notícias */}
      <div>
        {selectedTheme && (
          <div className="text-[10px] uppercase tracking-wider text-faint mb-2">
            Notícias — <span className="text-gold">{selectedTheme}</span>
          </div>
        )}
        {loadingNews ? (
          // Esqueleto com a forma dos cartões de notícia (fonte/data + título + resumo)
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="border-b border-line-soft pb-2 last:border-0">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-3 w-12" />
                  <Skeleton className="h-3 w-16" />
                </div>
                <Skeleton className="mt-1.5 h-3 w-3/4" />
                <Skeleton className="mt-1 h-2.5 w-full" />
              </div>
            ))}
          </div>
        ) : news.length === 0 ? (
          <p className="text-xs text-muted">
            {selectedTheme ? `Sem notícias para "${selectedTheme}".` : "Seleciona um tema para ver notícias."}
          </p>
        ) : (
          <div className="space-y-2">
            {news.slice(0, 8).map((n) => (
              <div key={n.id} className="border-b border-line-soft pb-2 last:border-0">
                <div className="flex items-start gap-2 flex-wrap">
                  <span className="rounded border border-line px-1 py-0.5 text-[9px] text-faint uppercase tracking-wider shrink-0">
                    {n.source}
                  </span>
                  {n.occurredAt && (
                    <span className="font-mono text-[9px] text-faint shrink-0">
                      {n.occurredAt.slice(0, 10)}
                    </span>
                  )}
                </div>
                {n.url ? (
                  <a
                    href={n.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 block text-xs text-text hover:text-gold transition"
                  >
                    {n.title}
                  </a>
                ) : (
                  <p className="mt-1 text-xs text-text">{n.title}</p>
                )}
                {n.description && (
                  <p className="mt-0.5 line-clamp-2 text-[10px] text-muted">{n.description}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Estatísticas rápidas do governo selecionado ──────────────────────────────

function GovStats({ gov }: { gov: GovernmentRecord | undefined }) {
  if (!gov) return null;

  function eur(v: number) {
    if (v >= 1e9) return `${(v / 1e9).toFixed(1)} Mil M€`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(1)} M€`;
    return `${v.toLocaleString("pt-PT")} €`;
  }

  return (
    <div className="grid grid-cols-3 gap-3">
      {[
        { label: "Contratos", value: gov.contractCount.toLocaleString("pt-PT"), accent: false },
        { label: "Despesa pública", value: eur(gov.totalSpending), accent: false },
        { label: "Sinais de alerta", value: gov.signalCount.toLocaleString("pt-PT"), accent: gov.signalCount > 0 },
      ].map((s) => (
        <div key={s.label} className="card p-3 text-center">
          <div className="text-[10px] uppercase tracking-wider text-faint">{s.label}</div>
          <div className={`mt-1 font-mono text-base font-medium tnum ${s.accent ? "text-flag" : "text-gold"}`}>
            {s.value}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Página principal ─────────────────────────────────────────────────────────

const CURRENT_YEAR = new Date().getFullYear();

export function HistoricoPage() {
  const [year, setYear] = useState(CURRENT_YEAR);
  const { ref: hazardsRef, visible: hazardsVisible } = useLazySection<HTMLDivElement>();
  const { ref: newsRef, visible: newsVisible } = useLazySection<HTMLDivElement>();

  // Dados do governo no ano selecionado
  const [powerData, setPowerData] = useState<PowerAtResponse | null>(null);
  const [powerLoading, setPowerLoading] = useState(false);
  const [powerError, setPowerError] = useState(false);

  // Lista de todos os governos
  const [govs, setGovs] = useState<GovernmentRecord[]>([]);

  // Timeline política
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);

  // Catástrofes
  const [hazardEvents, setHazardEvents] = useState<HazardEvent[]>([]);
  const [hazardTrend, setHazardTrend] = useState<HazardTrendPoint[]>([]);
  const [hazardRanking, setHazardRanking] = useState<HazardRankItem[]>([]);
  const [hazardLoading, setHazardLoading] = useState(false);

  // Notícias
  const [themes, setThemes] = useState<NewsTheme[]>([]);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [selectedTheme, setSelectedTheme] = useState("");
  const [themesLoading, setThemesLoading] = useState(false);
  const [newsLoading, setNewsLoading] = useState(false);

  // ── Governos (metadados leves, uma vez) ───────────────────────────────────
  useEffect(() => {
    apiFetch<GovernmentRecord[]>("/power/governments").then((d) => {
      if (Array.isArray(d)) setGovs(d);
    });
  }, []);

  // ── Poder + timeline — só quando o ano muda (inclui arranque) ─────────────
  useEffect(() => {
    const date = `${year}-07-01`;
    setPowerLoading(true);
    setPowerError(false);
    apiFetch<PowerAtResponse>(`/power/at?date=${date}`)
      .then((d) => {
        if (d) setPowerData(d);
        else setPowerError(true);
      })
      .catch(() => setPowerError(true))
      .finally(() => setPowerLoading(false));

    const from = `${year - 2}-01-01`;
    const to = `${year + 2}-12-31`;
    apiFetch<TimelineEvent[]>(`/power/timeline?from=${from}&to=${to}`)
      .then((d) => { if (Array.isArray(d)) setTimeline(d); });
  }, [year]);

  // ── Catástrofes — lazy quando a secção é visível, scoped ao ano ───────────
  useEffect(() => {
    if (!hazardsVisible) return;
    setHazardLoading(true);
    const from = Math.max(1755, year - 25);
    const to = year + 5;
    Promise.all([
      apiFetch<HazardEvent[]>("/hazards/historic"),
      apiFetch<HazardTrendPoint[]>(`/hazards/trend?from=${from}&to=${to}`),
      apiFetch<HazardRankItem[]>("/hazards/ranking?type=incêndio&metric=count"),
    ]).then(([ev, tr, rk]) => {
      if (Array.isArray(ev)) setHazardEvents(ev);
      if (Array.isArray(tr)) setHazardTrend(tr);
      if (Array.isArray(rk)) setHazardRanking(rk);
    }).finally(() => setHazardLoading(false));
  }, [hazardsVisible, year]);

  // ── Temas de notícias — só quando o painel entra em vista ─────────────────
  useEffect(() => {
    if (!newsVisible) return;
    setThemesLoading(true);
    apiFetch<NewsTheme[]>("/news/themes")
      .then((d) => { if (Array.isArray(d)) setThemes(d); })
      .finally(() => setThemesLoading(false));
  }, [newsVisible]);

  // ── Carrega notícias ao mudar o tema ─────────────────────────────────────
  useEffect(() => {
    if (!selectedTheme) { setNews([]); return; }
    setNewsLoading(true);
    apiFetch<NewsItem[]>(`/news?theme=${encodeURIComponent(selectedTheme)}&limit=10`)
      .then((d) => { if (Array.isArray(d)) setNews(d); })
      .finally(() => setNewsLoading(false));
  }, [selectedTheme]);

  // Governo ativo no ano selecionado (para estatísticas)
  const activeGov = useMemo(() => {
    return govs.find((g) => {
      const sy = parseInt(g.startDate?.slice(0, 4) ?? "0", 10);
      const ey = g.endDate ? parseInt(g.endDate.slice(0, 4), 10) : 9999;
      return year >= sy && year <= ey;
    });
  }, [govs, year]);

  const handleYearChange = useCallback((y: number) => setYear(y), []);

  // Eventos da timeline filtrados para o ano ±2 (para exibição)
  const nearTimeline = useMemo(
    () => timeline.filter((e) => {
      const y = parseInt(e.date?.slice(0, 4) ?? "0", 10);
      return Math.abs(y - year) <= 2;
    }),
    [timeline, year]
  );

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Análise / Histórico" title="Máquina do Tempo"
        desc="Seleciona um ano e vê quem governava, as catástrofes e as notícias — cruzados num só ecrã. De 1755 a hoje." />

        {/* Seletor de ano */}
        <div className="mt-6">
          <TimeScrubber year={year} onChange={handleYearChange} />
        </div>

        {/* Governo ativo + estatísticas */}
        <div className="mt-5 space-y-3">
          <PowerBar year={year} data={powerData} loading={powerLoading} error={powerError} />
          {activeGov && <GovStats gov={activeGov} />}
        </div>

        {/* Faixa de governos */}
        {govs.length > 0 && (
          <div className="mt-4">
            <GovTimeline govs={govs} year={year} onSelectYear={handleYearChange} />
          </div>
        )}

        {/* Timeline política */}
        {nearTimeline.length > 0 && (
          <div className="mt-4">
            <PoliticalTimeline events={nearTimeline} />
          </div>
        )}

        {/* Catástrofes — lazy + scoped ao ano */}
        <div ref={hazardsRef} className="mt-4">
          {!hazardsVisible ? (
            <div className="rounded-xl border border-line bg-surface/70 p-5 text-sm text-muted">
              Desliza para ver catástrofes e riscos do período…
            </div>
          ) : (
          <HazardHeatStrip
            year={year}
            events={hazardEvents}
            trend={hazardTrend}
            ranking={hazardRanking}
            loading={hazardLoading}
          />
          )}
        </div>

        {/* Notícias — lazy */}
        <div ref={newsRef} className="mt-4">
          {!newsVisible ? (
            <div className="card p-5 text-sm text-muted">Desliza para explorar notícias por tema…</div>
          ) : (
          <NewsPanel
            themes={themes}
            news={news}
            selectedTheme={selectedTheme}
            onTheme={setSelectedTheme}
            loadingThemes={themesLoading}
            loadingNews={newsLoading}
          />
          )}
        </div>

        {/* Disclaimer */}
        <p className="mt-8 text-center text-[11px] text-faint leading-relaxed">
          Indício, não veredicto — contexto histórico, não imputação de responsabilidade.
          Dados de fontes públicas; alguns registos históricos podem estar incompletos.
        </p>
    </div></div>
  );
}
