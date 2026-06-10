import { useEffect, useMemo, useState } from "react";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { SegControl } from "../components/system/charts";
import { RiskMap } from "../components/viz/RiskMap";
import { Cartogram, type CartogramMetric } from "../components/viz/Cartogram";
import { aggregateByDistrict } from "../components/viz/geo-aggregate";
import { DISTRICT_CENTROIDS } from "../components/viz/pt-districts";
import { getCoverageMap, getSociety } from "../api";
import { eur, num } from "../format";
import type { MunicipalityImpact } from "../types";

// Só duas métricas reais a partir de /coverage/map: quota de ajuste direto (tension) e despesa.
const METRICS: [CartogramMetric, string][] = [["tension", "AJUSTE DIRETO"], ["spending", "GASTO"]];
const VIEWS: [string, string][] = [["mapa", "Mapa"], ["cartograma", "Cartograma"]];
const riskC = (t: number) => (t >= 66 ? "var(--hostile)" : t >= 33 ? "var(--watch)" : "var(--good)");

export function SocietyPage() {
  // mapMunis: 1 "município" por distrito (region = distrito) → o RiskMap e o aggregateByDistrict
  // agregam-no a si próprio. Dados reais de /coverage/map (distrito de execução).
  const [mapMunis, setMapMunis] = useState<MunicipalityImpact[]>([]);
  const [munis, setMunis] = useState<MunicipalityImpact[]>([]); // /society (detalhe, best-effort)
  const [loading, setLoading] = useState(true);
  const [metric, setMetric] = useState<CartogramMetric>("tension");
  const [view, setView] = useState("mapa");
  const [sel, setSel] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getCoverageMap()
      .then(({ byDistrict }) => {
        if (!alive) return;
        setMapMunis(byDistrict
          .filter((d) => DISTRICT_CENTROIDS[d.district])
          .map((d) => ({
            name: d.district, region: d.district,
            population: 0, unemployment: 0, purchasingPower: 0,
            totalSpending: d.spending, perCapita: 0,
            contractCount: d.count, ajusteShare: d.ajusteShare,
            signalCount: 0, tensionIndex: Math.round(d.ajusteShare * 100),
          })));
      })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!sel) { setMunis([]); return; }
    let alive = true;
    getSociety().then((m) => { if (alive) setMunis(m); }).catch(() => {});
    return () => { alive = false; };
  }, [sel]);

  const districts = useMemo(() => aggregateByDistrict(mapMunis, DISTRICT_CENTROIDS), [mapMunis]);
  const selDistrict = districts.find((d) => d.district === sel) ?? null;
  const selMunis = useMemo(
    () => (sel ? munis.filter((m) => m.region === sel).sort((a, b) => b.tensionIndex - a.tensionIndex) : []),
    [munis, sel],
  );
  const totalSpending = districts.reduce((a, d) => a + d.spending, 0);
  const worst = districts.slice().sort((a, b) => b.tension - a.tension)[0];

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Análise / Sociedade" title="Impacto territorializado"
        desc="O risco projetado sobre o território — quota de ajuste direto e despesa por distrito de execução."
        right={<SegControl value={metric} options={METRICS} onChange={(m) => setMetric(m as CartogramMetric)} />} />

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Distritos com dados" v={loading ? "…" : num(districts.length)} />
        <Kpi k="Gasto total" v={loading ? "…" : eur(totalSpending)} />
        <Kpi k="Maior ajuste direto" v={worst ? worst.district : "—"} sub={worst ? `${Math.round(worst.tension)}% ajuste` : undefined} />
        <Kpi k="Municípios (society)" v={num(munis.length)} sub="detalhe" />
      </div>

      <div className="grid col-32">
        <Panel title="Risco por distrito" className="min-h-[320px]"
          right={<SegControl value={view} options={VIEWS} onChange={setView} />} bodyStyle={{ padding: view === "cartograma" ? 16 : 0 }}>
          <div style={{ height: "58vh", overflow: "hidden", position: "relative" }}>
            {loading ? <div style={{ display: "grid", placeItems: "center", height: "100%", fontSize: 13, color: "var(--ink-3)" }}>a cruzar dados…</div>
              : view === "cartograma"
                ? <div style={{ maxWidth: 520, margin: "0 auto" }}>
                    <Cartogram data={districts} metric={metric} selected={sel} onPick={(d) => setSel(d.district)} />
                    <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16, justifyContent: "center" }}>
                      <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>BAIXO</span>
                      <div style={{ width: 200, height: 8, background: "linear-gradient(90deg, var(--good), var(--watch), var(--hostile))" }} />
                      <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>ALTO</span>
                    </div>
                  </div>
                : <RiskMap society={mapMunis} onDistrictClick={(d) => setSel(d.district)} />}
            {!loading && districts.length === 0 && (
              <div className="mono" style={{ position: "absolute", left: 12, bottom: 12, fontSize: 10, color: "var(--ink-4)" }}>sem cobertura geográfica em /coverage/map</div>
            )}
          </div>
        </Panel>

        <Panel title={selDistrict ? selDistrict.district : "Selecione um distrito"} bodyStyle={{ padding: selDistrict ? 0 : 16 }}>
          {selDistrict ? (
            <div>
              <div style={{ padding: 14, borderBottom: "1px solid var(--line)" }}>
                <div className="kv"><span className="k">AJUSTE DIRETO</span><span className="v" style={{ color: riskC(selDistrict.tension) }}>{Math.round(selDistrict.tension)}%</span></div>
                <div className="kv"><span className="k">GASTO</span><span className="v">{eur(selDistrict.spending)}</span></div>
                <div className="kv"><span className="k">CONTRATOS</span><span className="v">{num(selDistrict.count)}</span></div>
              </div>
              {selMunis.length > 0 && (
                <>
                  <div className="mono" style={{ fontSize: 9.5, letterSpacing: "0.12em", color: "var(--ink-3)", padding: "10px 14px 4px" }}>MUNICÍPIOS (SOCIETY)</div>
                  {selMunis.slice(0, 8).map((m) => (
                    <div key={m.name} className="row-card" style={{ cursor: "default" }}>
                      <span className="tdot" style={{ background: riskC(m.tensionIndex), width: 8, height: 8 }} />
                      <span style={{ flex: 1, fontSize: 12 }}>{m.name}</span>
                      <span className="mono" style={{ fontSize: 10, color: "var(--ink-3)" }}>{m.tensionIndex}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          ) : <div style={{ fontSize: 12, color: "var(--ink-3)", lineHeight: 1.6 }}>Clica num distrito no mapa ou cartograma para ver o detalhe: quota de ajuste direto, despesa e nº de contratos.</div>}
        </Panel>
      </div>
    </div></div>
  );
}
