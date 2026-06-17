import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getIngestStatus, getQueue, getQueueSummary } from "../api";
import { CoaPanel } from "../components/maven/CoaPanel";
import { BoardPicker } from "../components/maven/BoardPicker";
import { QueueFilters } from "../components/maven/QueueFilters";
import { QueueList } from "../components/maven/QueueList";
import { ObjectInspector } from "../components/maven/ObjectInspector";
import { SalaContextPanel } from "../components/maven/SalaContextPanel";
import { Kpi, PageHead, Panel } from "../components/system/Panel";
import { num } from "../format";
import type { QueueItem, QueueItemKind, QueueSeverity, QueueSummary } from "../types";

function refreshedLabel(iso: string | null | undefined): string {
  if (!iso) return "—";
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `há ${h}h` : `há ${Math.floor(h / 24)}d`;
}

function queueParams(
  kind: QueueItemKind | "",
  severity: QueueSeverity | "",
  geocod: string,
  dateFrom: string,
  dateTo: string,
): Record<string, string> {
  const p: Record<string, string> = {};
  if (kind) p.kind = kind;
  if (severity) p.severity = severity;
  if (geocod) p.geocod = geocod;
  if (dateFrom) p.dateFrom = dateFrom;
  if (dateTo) p.dateTo = dateTo;
  return p;
}

function QueueItemSummary({ item }: { item: QueueItem }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: 12 }}>
      <div>
        <div style={{ fontSize: 10, color: "var(--ink-3)", textTransform: "uppercase", letterSpacing: 1 }}>Resumo</div>
        <div style={{ fontSize: 13, marginTop: 4 }}>{item.summary || "—"}</div>
      </div>
      {item.verdict && (
        <div>
          <div style={{ fontSize: 10, color: "var(--ink-3)", textTransform: "uppercase", letterSpacing: 1 }}>Veredicto juiz-IA</div>
          <div style={{ fontSize: 12, marginTop: 4, color: "var(--watch)" }}>{item.verdict}</div>
        </div>
      )}
      {item.sources.length > 0 && (
        <Panel title={`Fontes (${item.sources.length})`} pad bodyStyle={{ padding: 0 }}>
          <div>
            {item.sources.map((s) => (
              <div key={`${s.kind}-${s.id}`} className="row-card" style={{ cursor: "default" }}>
                <span className="chip neutral" style={{ fontSize: 9 }}>{s.kind}</span>
                <div style={{ flex: 1, minWidth: 0, fontSize: 12, overflow: "hidden", textOverflow: "ellipsis" }}>
                  {s.href ? (
                    <a href={s.href} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>{s.label}</a>
                  ) : s.label}
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}
      <div style={{ fontSize: 11, color: "var(--ink-3)" }}>
        Sem objeto Foundry ligado — selecciona outro item ou abre a entidade nas fontes.
      </div>
    </div>
  );
}

export function SalaPage() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [summary, setSummary] = useState<QueueSummary | null>(null);
  const [refreshedAt, setRefreshedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [kind, setKind] = useState<QueueItemKind | "">("");
  const [severity, setSeverity] = useState<QueueSeverity | "">("");
  const [geocodFilter, setGeocodFilter] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const params = useMemo(
    () => queueParams(kind, severity, geocodFilter, dateFrom, dateTo),
    [kind, severity, geocodFilter, dateFrom, dateTo],
  );
  const latestRunIdRef = useRef<number | null>(null);

  const loadQueue = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent ?? false;
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setErr(null);
    try {
      const [q, s] = await Promise.all([getQueue(params), getQueueSummary()]);
      setItems(q.items);
      setSummary(s);
      setRefreshedAt(q.meta.refreshedAt);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      if (!silent) setLoading(false);
      else setRefreshing(false);
    }
  }, [params]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const status = await getIngestStatus();
        if (!alive) return;
        const maxId = status.runs.reduce((m, r) => Math.max(m, r.id), 0);
        if (latestRunIdRef.current !== null && maxId > latestRunIdRef.current) {
          void loadQueue({ silent: true });
        }
        latestRunIdRef.current = maxId;
      } catch {
        /* poll silencioso */
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 60_000);
    return () => { alive = false; clearInterval(id); };
  }, [loadQueue]);

  useEffect(() => {
    if (selectedId && !items.some((i) => i.id === selectedId)) {
      setSelectedId(null);
    }
  }, [items, selectedId]);

  const selected = useMemo(
    () => items.find((i) => i.id === selectedId) ?? null,
    [items, selectedId],
  );

  const handleGeocodSelect = useCallback((geocod: string) => {
    setGeocodFilter((prev) => (prev === geocod ? "" : geocod));
  }, []);

  const handleSavedToBoard = useCallback((boardTitle: string) => {
    setSavedMsg(`Guardado em «${boardTitle}»`);
    setTimeout(() => setSavedMsg(null), 4000);
  }, []);

  const handleDateRangeChange = useCallback((from: string, to: string) => {
    setDateFrom(from);
    setDateTo(to);
  }, []);

  return (
    <div
      className="work"
      style={{
        display: "grid",
        gridTemplateColumns: "280px 1fr 360px",
        gridTemplateRows: "auto 1fr",
        gap: 12,
        padding: 14,
        overflow: "hidden",
        boxSizing: "border-box",
      }}
    >
      <div style={{ gridColumn: "1 / -1" }}>
        <PageHead
          crumb="Centro / Sala"
          title="Sala de Operações"
          desc="Pistas para investigação — não veredictos. Fila unificada com scoring Maven: sinais, leads e descobertas."
          right={
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                className="chip neutral"
                style={{ fontSize: 11 }}
                title={refreshedAt ? new Date(refreshedAt).toLocaleString("pt-PT") : undefined}
              >
                Atualizado {refreshedLabel(refreshedAt)}
              </span>
              <button
                type="button"
                className="kbtn"
                disabled={loading || refreshing}
                onClick={() => void loadQueue({ silent: true })}
              >
                {refreshing ? "A actualizar…" : "Actualizar fila"}
              </button>
            </div>
          }
        />
        <div className="kpis" style={{ marginBottom: 8 }}>
          <Kpi accent k="Total na fila" v={loading ? "…" : num(summary?.total ?? 0)} sub="scoring unificado" />
          <Kpi k="Sinais" v={loading ? "…" : num(summary?.byKind.signal ?? 0)} />
          <Kpi k="Leads" v={loading ? "…" : num(summary?.byKind.lead ?? 0)} />
          <Kpi k="Descobertas" v={loading ? "…" : num(summary?.byKind.discovery ?? 0)} />
          <Kpi k="Score máximo" v={loading ? "…" : num(summary?.topScore ?? 0)} sub="prioridade" />
        </div>
        {err && (
          <div style={{ fontSize: 12, color: "var(--bad)", marginBottom: 8 }}>Erro ao carregar fila: {err}</div>
        )}
        {savedMsg && (
          <div style={{ fontSize: 12, color: "var(--accent)", marginBottom: 8 }}>{savedMsg}</div>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", minHeight: 0, overflow: "hidden" }}>
        <Panel
          title="Fila"
          right={geocodFilter ? (
            <span className="kbtn" onClick={() => setGeocodFilter("")} title="Limpar filtro geo">
              GEO {geocodFilter} ✕
            </span>
          ) : undefined}
          bodyStyle={{ padding: 0, display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}
          style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}
        >
          <div style={{ padding: "8px 10px", borderBottom: "1px solid var(--line)" }}>
            <QueueFilters kind={kind} severity={severity} onKindChange={setKind} onSeverityChange={setSeverity} />
          </div>
          <div style={{ flex: 1, overflow: "auto", minHeight: 0 }}>
            <QueueList
              items={items}
              selectedId={selectedId}
              onSelect={setSelectedId}
              loading={loading}
            />
          </div>
        </Panel>
      </div>

      <div style={{ minHeight: 0, overflow: "hidden" }}>
        <SalaContextPanel
          selectedGeocod={geocodFilter || null}
          onGeocodSelect={handleGeocodSelect}
          onDateRangeChange={handleDateRangeChange}
        />
      </div>

      <div style={{ minHeight: 0, overflow: "auto" }}>
        {selected ? (
          <>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginBottom: 8 }}>
              <button type="button" className="kbtn primary" onClick={() => setPickerOpen(true)}>
                Guardar na pasta
              </button>
            </div>
            <div style={{ marginBottom: 12 }}>
              <CoaPanel item={selected} />
            </div>
            {selected.foundryType && selected.foundryId ? (
              <ObjectInspector
                type={selected.foundryType}
                id={selected.foundryId}
                compact
              />
            ) : (
              <Panel title={selected.title} pad>
                <QueueItemSummary item={selected} />
              </Panel>
            )}
          </>
        ) : (
          <Panel title="Inspector" pad>
            <div style={{ fontSize: 12, color: "var(--ink-3)", padding: "12px 0" }}>
              Selecciona um item da fila para ver o resumo ou o objeto Foundry ligado.
            </div>
          </Panel>
        )}
      </div>

      {pickerOpen && selected && (
        <BoardPicker
          queueItem={selected}
          onClose={() => setPickerOpen(false)}
          onSaved={handleSavedToBoard}
        />
      )}
    </div>
  );
}
