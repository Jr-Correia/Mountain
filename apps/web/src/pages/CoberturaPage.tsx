import { useEffect, useState } from "react";
import { Header } from "../components/Header";
import { Module } from "../components/system/Module";
import { MetricReadout } from "../components/system/MetricReadout";
import { StatusLED } from "../components/system/StatusLED";
import { DataTable, type Column } from "../components/system/DataTable";
import { Timeline } from "../components/system/Timeline";
import { RiskMap } from "../components/viz/RiskMap";
import { coverageYearBuckets } from "../components/viz/coverage-buckets";
import { getCoverage, getCoverageMap, type CoverageData, type SourceHealthRow, type IngestRunRow } from "../api";
import type { MunicipalityImpact } from "../types";
import { num, dateLabel } from "../format";

const runState = (s: string | null | undefined): "ok" | "warn" | "error" =>
  s === "ok" ? "ok" : s === "error" ? "error" : "warn";

/**
 * Estado / Cobertura (Fase D): consolida cobertura por ano, saúde das fontes,
 * ingestões recentes e estado do sistema — e monta o mapa de risco por distrito.
 */
export function CoberturaPage() {
  const [cov, setCov] = useState<CoverageData | null>(null);
  const [mapRows, setMapRows] = useState<MunicipalityImpact[]>([]);

  useEffect(() => {
    getCoverage().then(setCov).catch(() => {});
    // mapa real: distrito (de execution_location) → cor por % de ajuste direto, altura por despesa
    getCoverageMap()
      .then(({ byDistrict }) =>
        setMapRows(
          byDistrict.map((d) => ({
            name: d.district, region: d.district,
            population: 0, unemployment: 0, purchasingPower: 0,
            totalSpending: d.spending, perCapita: 0,
            contractCount: d.count, ajusteShare: d.ajusteShare,
            signalCount: 0, tensionIndex: Math.round(d.ajusteShare * 100),
          })),
        ),
      )
      .catch(() => {});
  }, []);

  const buckets = cov ? coverageYearBuckets(cov.byYear) : [];
  const activeSources = cov ? cov.sources.filter((s) => s.recordCount > 0).length : 0;

  const sourceCols: Column<SourceHealthRow>[] = [
    { key: "source", label: "Fonte", render: (s) => <span className="text-text">{s.source}</span> },
    { key: "recordCount", label: "Registos", align: "right", render: (s) => num(s.recordCount) },
    { key: "status", label: "Estado", render: (s) => <StatusLED state={runState(s.lastRun?.status)} label={s.lastRun?.status ?? "sem dados"} /> },
    { key: "last", label: "Última corrida", render: (s) => <span className="text-faint">{dateLabel(s.lastRun?.finishedAt ?? s.lastRun?.startedAt ?? null)}</span> },
  ];

  const runCols: Column<IngestRunRow>[] = [
    { key: "source", label: "Fonte", render: (r) => <span className="text-text">{r.source}</span> },
    { key: "status", label: "Estado", render: (r) => <StatusLED state={runState(r.status)} label={r.status ?? "—"} /> },
    { key: "records_upserted", label: "Gravados", align: "right", render: (r) => num(r.records_upserted ?? 0) },
    { key: "finished_at", label: "Fim", render: (r) => <span className="text-faint">{dateLabel(r.finished_at ?? r.started_at ?? null)}</span> },
  ];

  return (
    <div className="flex h-dvh flex-col">
      <Header right={cov?.freshness.lastIngest ? <span className="font-mono text-xs text-faint">última ingestão {dateLabel(cov.freshness.lastIngest)}</span> : undefined} />
      <div className="grid flex-1 grid-cols-1 gap-3 overflow-auto p-3 lg:grid-cols-[360px_1fr]">

        {/* esquerda: KPIs + estado do sistema + cobertura por ano */}
        <div className="flex flex-col gap-3">
          <Module title="Cobertura">
            <div className="grid grid-cols-2 gap-3">
              <MetricReadout label="Contratos" value={cov ? num(cov.totals.contracts) : "…"} />
              <MetricReadout label="Entidades" value={cov ? num(cov.totals.entities) : "…"} />
              <MetricReadout label="Fontes ativas" value={cov ? num(activeSources) : "…"} />
              <MetricReadout label="Sem data" value={cov ? num(cov.totals.withoutDate) : "…"} />
            </div>
          </Module>

          <Module title="Estado do sistema">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between"><span className="text-xs text-muted">API</span><StatusLED state={cov?.status.api ?? "warn"} label={cov?.status.api ?? "…"} /></div>
              <div className="flex items-center justify-between"><span className="text-xs text-muted">Cache</span><StatusLED state={cov?.status.cache ?? "warn"} label={cov ? cov.cacheBackend : "…"} /></div>
              <div className="flex items-center justify-between"><span className="text-xs text-muted">Dados</span><StatusLED state={cov?.status.data ?? "warn"} label={cov?.freshness.hours != null ? `${Math.round(cov.freshness.hours)}h` : "…"} /></div>
            </div>
          </Module>

          <Module title="Cobertura por ano (valor)" className="flex-1">
            <div className="h-[180px]">
              <Timeline buckets={buckets} />
            </div>
          </Module>
        </div>

        {/* direita: mapa de risco por distrito */}
        <Module title="Mapa de risco por distrito" className="min-h-[320px]">
          <div className="h-[58vh] overflow-hidden rounded-md">
            {mapRows.length === 0 ? (
              <div className="grid h-full place-items-center text-xs text-faint">A carregar cobertura geográfica…</div>
            ) : (
              <RiskMap society={mapRows} />
            )}
          </div>
          <p className="mt-2 px-1 text-[10px] text-faint">Altura = despesa do distrito · cor = quota de ajuste direto (verde→âmbar→vermelho).</p>
        </Module>

        {/* baixo, largura total */}
        <Module title="Fontes" className="lg:col-span-2">
          <DataTable columns={sourceCols} rows={cov?.sources ?? []} keyField="source" />
        </Module>
        <Module title="Ingestões recentes" className="lg:col-span-2">
          <DataTable columns={runCols} rows={cov?.runs ?? []} keyField="id" />
        </Module>
      </div>
    </div>
  );
}
