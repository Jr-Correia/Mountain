import { useEffect, useState } from "react";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { StatusLED } from "../components/system/StatusLED";
import { Timeline } from "../components/system/Timeline";
import { RiskMap } from "../components/viz/RiskMap";
import { coverageYearBuckets } from "../components/viz/coverage-buckets";
import { getCoverage, getCoverageMap, type CoverageData } from "../api";
import type { MunicipalityImpact } from "../types";
import { num, dateLabel } from "../format";

const runState = (s: string | null | undefined): "ok" | "warn" | "error" =>
  s === "ok" || s === "done" ? "ok" : s === "error" ? "error" : "warn";

/** Estado / Cobertura: cobertura por ano, saúde do sistema e das fontes, ingestões,
 *  e o mapa de risco por distrito (deck.gl). */
export function CoberturaPage() {
  const [cov, setCov] = useState<CoverageData | null>(null);
  const [mapRows, setMapRows] = useState<MunicipalityImpact[]>([]);

  useEffect(() => {
    getCoverage().then(setCov).catch(() => {});
    getCoverageMap()
      .then(({ byDistrict }) =>
        setMapRows(byDistrict.map((d) => ({
          name: d.district, region: d.district,
          population: 0, unemployment: 0, purchasingPower: 0,
          totalSpending: d.spending, perCapita: 0,
          contractCount: d.count, ajusteShare: d.ajusteShare,
          signalCount: 0, tensionIndex: Math.round(d.ajusteShare * 100),
        }))),
      )
      .catch(() => {});
  }, []);

  const buckets = cov ? coverageYearBuckets(cov.byYear) : [];
  const activeSources = cov ? cov.sources.filter((s) => s.recordCount > 0).length : 0;

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Estado / Cobertura" title="Cobertura & Saúde do Sistema"
        desc="Antes de confiar numa conclusão: quão fresca e completa é a base que a sustenta." />

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Contratos" v={cov ? num(cov.totals.contracts) : "…"} />
        <Kpi k="Entidades" v={cov ? num(cov.totals.entities) : "…"} />
        <Kpi k="Fontes ativas" v={cov ? num(activeSources) : "…"} />
        <Kpi k="Sem data" v={cov ? num(cov.totals.withoutDate) : "…"} sub="cobertura honesta" />
      </div>

      <div className="grid col-32" style={{ marginBottom: 12 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <Panel title="Estado do sistema" bodyStyle={{ padding: 12 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span style={{ fontSize: 12, color: "var(--ink-2)" }}>API</span><StatusLED state={cov?.status.api ?? "warn"} label={cov?.status.api ?? "…"} /></div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span style={{ fontSize: 12, color: "var(--ink-2)" }}>Cache</span><StatusLED state={cov?.status.cache ?? "warn"} label={cov ? cov.cacheBackend : "…"} /></div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><span style={{ fontSize: 12, color: "var(--ink-2)" }}>Dados</span><StatusLED state={cov?.status.data ?? "warn"} label={cov?.freshness.hours != null ? `${Math.round(cov.freshness.hours)}h` : "…"} /></div>
            </div>
          </Panel>
          <Panel title="Cobertura por ano (valor)" bodyStyle={{ padding: 12 }}>
            <div style={{ height: 180 }}><Timeline buckets={buckets} /></div>
          </Panel>
        </div>

        <Panel title="Mapa de risco por distrito" className="min-h-[320px]" bodyStyle={{ padding: 0 }}>
          <div style={{ height: "58vh", overflow: "hidden" }}>
            {mapRows.length === 0
              ? <div style={{ display: "grid", placeItems: "center", height: "100%", fontSize: 12, color: "var(--ink-4)" }}>A carregar cobertura geográfica…</div>
              : <RiskMap society={mapRows} />}
          </div>
          <p className="mono" style={{ padding: "6px 10px", fontSize: 10, color: "var(--ink-4)" }}>Altura = despesa do distrito · cor = quota de ajuste direto (verde→âmbar→vermelho).</p>
        </Panel>
      </div>

      <Panel title="Fontes" bodyStyle={{ padding: 0 }}>
        <table className="dt">
          <thead><tr><th>FONTE</th><th style={{ textAlign: "right" }}>REGISTOS</th><th>ESTADO</th><th>ÚLTIMA CORRIDA</th></tr></thead>
          <tbody>
            {(cov?.sources ?? []).map((s) => (
              <tr key={s.source}>
                <td>{s.source}</td>
                <td className="m" style={{ textAlign: "right" }}>{num(s.recordCount)}</td>
                <td><StatusLED state={runState(s.lastRun?.status)} label={s.lastRun?.status ?? (s.recordCount > 0 ? "sem corrida" : "vazio")} /></td>
                <td className="muted">{dateLabel(s.lastRun?.finishedAt ?? s.lastRun?.startedAt ?? null)}</td>
              </tr>
            ))}
            {!cov && <tr><td colSpan={4} style={{ padding: 14, color: "var(--ink-3)" }}>a carregar…</td></tr>}
          </tbody>
        </table>
      </Panel>

      <Panel title="Ingestões recentes" bodyStyle={{ padding: 0 }} style={{ marginTop: 12 }}>
        <table className="dt">
          <thead><tr><th>FONTE</th><th>ESTADO</th><th style={{ textAlign: "right" }}>GRAVADOS</th><th>FIM</th></tr></thead>
          <tbody>
            {(cov?.runs ?? []).map((r) => (
              <tr key={r.id}>
                <td>{r.source}</td>
                <td><StatusLED state={runState(r.status)} label={r.status ?? "—"} /></td>
                <td className="m" style={{ textAlign: "right" }}>{num(r.records_upserted ?? 0)}</td>
                <td className="muted">{dateLabel(r.finished_at ?? r.started_at ?? null)}</td>
              </tr>
            ))}
            {!cov && <tr><td colSpan={4} style={{ padding: 14, color: "var(--ink-3)" }}>a carregar…</td></tr>}
          </tbody>
        </table>
      </Panel>
    </div></div>
  );
}
