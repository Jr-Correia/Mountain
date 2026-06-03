import { useEffect, useMemo, useState } from "react";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { SegControl } from "../components/system/charts";
import { RiskMap } from "../components/viz/RiskMap";
import { Cartogram, type CartogramMetric } from "../components/viz/Cartogram";
import { aggregateByDistrict } from "../components/viz/geo-aggregate";
import { DISTRICT_CENTROIDS } from "../components/viz/pt-districts";
import { getSociety } from "../api";
import { eur, num } from "../format";
import type { MunicipalityImpact } from "../types";

const METRICS: [CartogramMetric, string][] = [["tension", "TENSÃO"], ["spending", "GASTO"], ["signals", "SINAIS"]];
const VIEWS: [string, string][] = [["mapa", "Mapa"], ["cartograma", "Cartograma"]];
const tensionColor = (t: number) => (t >= 66 ? "var(--hostile)" : t >= 33 ? "var(--watch)" : "var(--good)");

export function SocietyPage() {
  const [munis, setMunis] = useState<MunicipalityImpact[]>([]);
  const [loading, setLoading] = useState(true);
  const [metric, setMetric] = useState<CartogramMetric>("tension");
  const [view, setView] = useState("mapa");
  const [sel, setSel] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getSociety().then((m) => { if (alive) { setMunis(m); setLoading(false); } }).catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const districts = useMemo(() => aggregateByDistrict(munis, DISTRICT_CENTROIDS), [munis]);
  const selDistrict = districts.find((d) => d.district === sel) ?? null;
  const selMunis = useMemo(
    () => (sel ? munis.filter((m) => m.region === sel).sort((a, b) => b.tensionIndex - a.tensionIndex) : []),
    [munis, sel],
  );
  const totalSpending = munis.reduce((a, m) => a + (m.totalSpending || 0), 0);
  const worst = districts.slice().sort((a, b) => b.tension - a.tension)[0];

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Análise / Sociedade" title="Impacto territorializado"
        desc="O risco projetado sobre o território — distrito a distrito."
        right={<SegControl value={metric} options={METRICS} onChange={(m) => setMetric(m as CartogramMetric)} />} />

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Municípios" v={loading ? "…" : num(munis.length)} />
        <Kpi k="Distritos com dados" v={loading ? "…" : num(districts.length)} />
        <Kpi k="Gasto total" v={loading ? "…" : eur(totalSpending)} />
        <Kpi k="Distrito de maior tensão" v={worst ? worst.district : "—"} sub={worst ? `tensão ${Math.round(worst.tension)}` : undefined} />
      </div>

      <div className="grid col-32">
        <Panel title="Risco por distrito" className="min-h-[320px]"
          right={<SegControl value={view} options={VIEWS} onChange={setView} />} bodyStyle={{ padding: view === "cartograma" ? 16 : 0 }}>
          <div style={{ height: "58vh", overflow: "hidden", position: "relative" }}>
            {loading ? (
              <div style={{ display: "grid", placeItems: "center", height: "100%", fontSize: 13, color: "var(--ink-3)" }}>a cruzar dados…</div>
            ) : view === "cartograma" ? (
              <div style={{ maxWidth: 520, margin: "0 auto" }}>
                <Cartogram data={districts} metric={metric} selected={sel} onPick={(d) => setSel(d.district)} />
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 16, justifyContent: "center" }}>
                  <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>BAIXO</span>
                  <div style={{ width: 200, height: 8, background: "linear-gradient(90deg, var(--good), var(--watch), var(--hostile))" }} />
                  <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>ALTO</span>
                </div>
              </div>
            ) : (
              <RiskMap society={munis} onDistrictClick={(d) => setSel(d.district)} />
            )}
            {!loading && districts.length === 0 && (
              <div className="mono" style={{ position: "absolute", left: 12, bottom: 12, fontSize: 10, color: "var(--ink-4)", letterSpacing: "0.08em" }}>
                cobertura territorial esparsa — /society sem distritos mapeados
              </div>
            )}
          </div>
        </Panel>

        <Panel title={selDistrict ? selDistrict.district : "Selecione um distrito"} bodyStyle={{ padding: selDistrict ? 0 : 16 }}>
          {selDistrict ? (
            <div>
              <div style={{ padding: 14, borderBottom: "1px solid var(--line)" }}>
                <div className="kv"><span className="k">TENSÃO MÁX.</span><span className="v" style={{ color: tensionColor(selDistrict.tension) }}>{Math.round(selDistrict.tension)}</span></div>
                <div className="kv"><span className="k">GASTO</span><span className="v">{eur(selDistrict.spending)}</span></div>
                <div className="kv"><span className="k">SINAIS</span><span className="v">{num(selDistrict.signals)}</span></div>
                <div className="kv"><span className="k">CONTRATOS</span><span className="v">{num(selDistrict.count)}</span></div>
              </div>
              <div className="mono" style={{ fontSize: 9.5, letterSpacing: "0.12em", color: "var(--ink-3)", padding: "10px 14px 4px" }}>MUNICÍPIOS DE MAIOR TENSÃO</div>
              {selMunis.slice(0, 8).map((m) => (
                <div key={m.name} className="row-card" style={{ cursor: "default" }}>
                  <span className="tdot" style={{ background: tensionColor(m.tensionIndex), width: 8, height: 8 }} />
                  <span style={{ flex: 1, fontSize: 12 }}>{m.name}</span>
                  <span className="mono" style={{ fontSize: 10, color: "var(--ink-3)" }}>{m.tensionIndex} · {eur(m.perCapita)}/hab</span>
                </div>
              ))}
              {selMunis.length === 0 && <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>Sem municípios registados neste distrito.</div>}
            </div>
          ) : <div style={{ fontSize: 12, color: "var(--ink-3)", lineHeight: 1.6 }}>Clica num distrito no mapa ou cartograma para ver o detalhe: tensão, gasto, sinais e os municípios mais expostos.</div>}
        </Panel>
      </div>
    </div></div>
  );
}
