import { useEffect, useState } from "react";
import { getLenses, getLensKpis } from "../api";
import type { LensSummary, LensKpiResult, KpiRow, OkrRow } from "../types";

const SIGNAL: Record<string, string> = { green: "#16a34a", red: "#dc2626", gray: "#6b7280" };

export function LentesPage() {
  const [list, setList] = useState<LensSummary[]>([]);
  const [active, setActive] = useState<string>("financeiro");
  const [data, setData] = useState<LensKpiResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getLenses().then(setList).catch((e) => setErr(String(e)));
  }, []);

  useEffect(() => {
    if (!active) return;
    setLoading(true); setErr(null);
    getLensKpis(active)
      .then(setData)
      .catch((e) => { setErr(String(e)); setData(null); })
      .finally(() => setLoading(false));
  }, [active]);

  return (
    <div style={{ padding: 24, maxWidth: 960 }}>
      <h1 style={{ fontSize: 20, fontWeight: 600 }}>Lentes (KPI por audiência)</h1>
      <p style={{ color: "#6b7280", fontSize: 13 }}>
        Conjuntos curados de indicadores país×ano. Semáforo = variação ano-a-ano segundo polaridade curada.
        OKR só aparece quando existe meta oficial ingerida (<code>source_url</code>); corre <code>bun run ingest:targets</code>.
      </p>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "16px 0" }}>
        {list.map((l) => (
          <button
            key={l.id}
            onClick={() => setActive(l.id)}
            style={{
              padding: "8px 14px",
              borderRadius: 8,
              border: active === l.id ? "2px solid #2563eb" : "1px solid #e5e7eb",
              background: active === l.id ? "#eff6ff" : "#fff",
              cursor: "pointer",
              fontSize: 13,
            }}
          >
            {l.title}
          </button>
        ))}
      </div>

      {err && <div style={{ color: "#dc2626", marginBottom: 12 }}>{err}</div>}
      {loading && <div style={{ color: "#6b7280" }}>A calcular KPIs…</div>}

      {data && !loading && (
        <div style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 16 }}>
          <p style={{ fontSize: 13, color: "#374151", marginBottom: 12 }}>{data.lens.rationale}</p>
          <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ textAlign: "left", color: "#6b7280" }}>
                <th style={{ padding: "6px 8px" }}></th>
                <th style={{ padding: "6px 8px" }}>Indicador</th>
                <th style={{ padding: "6px 8px" }}>Ano</th>
                <th style={{ padding: "6px 8px" }}>Valor</th>
                <th style={{ padding: "6px 8px" }}>Δ YoY</th>
                <th style={{ padding: "6px 8px" }}>OKR</th>
              </tr>
            </thead>
            <tbody>
              {data.kpis.map((k, i) => (
                <KpiTableRow key={k.seriesId} k={k} okr={data.okrs[i]} />
              ))}
            </tbody>
          </table>

          {data.highlightedRelations.length > 0 && (
            <div style={{ marginTop: 16, fontSize: 12, color: "#6b7280" }}>
              <strong>Relações sugeridas</strong> (abrir em Relacionar):
              <ul>
                {data.highlightedRelations.map((r, i) => (
                  <li key={i}>
                    <a href={`/relacionar?x=${encodeURIComponent(r.x)}&y=${encodeURIComponent(r.y)}`}>
                      {r.note}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function KpiTableRow({ k, okr }: { k: KpiRow; okr?: OkrRow }) {
  const fmt = (n: number | null, u?: string | null) =>
    n == null ? "—" : `${n.toLocaleString("pt-PT", { maximumFractionDigits: 2 })}${u ? ` ${u}` : ""}`;
  const okrLabel = okr?.sourceUrl
    ? okr.status === "on_track" ? "No rumo" : okr.status === "off_track" ? "Fora" : "—"
    : null;
  return (
    <tr style={{ borderTop: "1px solid #f3f4f6" }}>
      <td style={{ padding: "8px" }}>
        <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 999, background: SIGNAL[k.signal] }} />
      </td>
      <td style={{ padding: "8px" }}>
        <div style={{ fontWeight: 600 }}>{k.label}</div>
        <div style={{ fontSize: 11, color: "#9ca3af" }}>{k.source} · {k.spanYears} anos</div>
      </td>
      <td style={{ padding: "8px" }}>{k.year ?? "—"}</td>
      <td style={{ padding: "8px" }}>{fmt(k.value, k.unit)}</td>
      <td style={{ padding: "8px" }}>
        {k.delta == null ? "—" : (
          <>
            {fmt(k.delta, k.unit)}
            {k.deltaPct != null && <span style={{ color: "#6b7280" }}> ({k.deltaPct.toFixed(1)}%)</span>}
          </>
        )}
      </td>
      <td style={{ padding: "8px", fontSize: 12 }}>
        {okr?.sourceUrl ? (
          <>
            <div>{fmt(okr.targetValue, k.unit)} ({okr.targetYear})</div>
            <div style={{ color: okr.status === "on_track" ? "#16a34a" : "#dc2626" }}>{okrLabel}</div>
            <a href={okr.sourceUrl} target="_blank" rel="noreferrer" style={{ fontSize: 11 }}>Fonte</a>
          </>
        ) : "—"}
      </td>
    </tr>
  );
}
