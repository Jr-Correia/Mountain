import { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { getRelateSeries, getRelate } from "../api";
import type { CountrySerie, RelateResult } from "../types";

const SEED_X = "contracts:total_value";

export function RelacionarPage() {
  const [params] = useSearchParams();
  const [xSeries, setXSeries] = useState<CountrySerie[]>([]);
  const [ySeries, setYSeries] = useState<CountrySerie[]>([]);
  const [xQ, setXQ] = useState("");
  const [yQ, setYQ] = useState("");
  const [x, setX] = useState(params.get("x") || SEED_X);
  const [y, setY] = useState(params.get("y") || "");
  const [res, setRes] = useState<RelateResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const searchSeries = useCallback(async (q: string, which: "x" | "y") => {
    const rows = await getRelateSeries({ q: q || undefined, limit: 40 });
    if (which === "x") setXSeries(rows);
    else setYSeries(rows);
  }, []);

  useEffect(() => {
    getRelateSeries({ limit: 40 }).then((s) => {
      setXSeries(s);
      setYSeries(s);
      const firstInd = s.find((it) => it.id.startsWith("ind:") && it.id !== SEED_X);
      if (firstInd && !params.get("y")) setY(firstInd.id);
    }).catch((e) => setErr(String(e)));
  }, [params]);

  useEffect(() => {
    const t = setTimeout(() => { void searchSeries(xQ, "x"); }, 300);
    return () => clearTimeout(t);
  }, [xQ, searchSeries]);

  useEffect(() => {
    const t = setTimeout(() => { void searchSeries(yQ, "y"); }, 300);
    return () => clearTimeout(t);
  }, [yQ, searchSeries]);

  async function run() {
    if (!x || !y) return;
    setLoading(true); setErr(null);
    try { setRes(await getRelate(x, y)); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); setRes(null); }
    finally { setLoading(false); }
  }

  const badge = (v: string) =>
    v === "valido" ? { t: "relação plausível", c: "#16a34a" }
    : v === "espuria" ? { t: "provável espúria", c: "#dc2626" }
    : { t: "dados insuficientes", c: "#6b7280" };

  return (
    <div style={{ padding: 24, maxWidth: 920 }}>
      <h1 style={{ fontSize: 20, fontWeight: 600 }}>Relacionar dados (país × ano)</h1>
      <p style={{ color: "#6b7280", fontSize: 13 }}>
        Escolhe dois dados nacionais. O motor calcula a relação <strong>sobre as diferenças</strong> e
        desmascara correlações que só existem porque ambos sobem com o tempo.
        <em> Correlação, não causalidade. Pista, não veredicto.</em>
      </p>

      <div style={{ display: "flex", gap: 12, margin: "16px 0", flexWrap: "wrap" }}>
        <Picker label="X" value={x} onChange={setX} series={xSeries} q={xQ} onQ={setXQ} />
        <Picker label="Y" value={y} onChange={setY} series={ySeries} q={yQ} onQ={setYQ} />
        <button onClick={run} disabled={loading || !x || !y} style={{ padding: "8px 16px" }}>
          {loading ? "A calcular…" : "Relacionar"}
        </button>
      </div>

      {err && <div style={{ color: "#dc2626" }}>{err}</div>}

      {res && (
        <div style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ background: badge(res.correlate.verdict).c, color: "#fff", padding: "2px 10px", borderRadius: 999, fontSize: 12 }}>
              {badge(res.correlate.verdict).t}
            </span>
            <strong>{res.x.label}</strong> × <strong>{res.y.label}</strong>
          </div>

          <table style={{ marginTop: 12, fontSize: 13, borderCollapse: "collapse" }}>
            <tbody>
              <Row k="r em níveis (enganador)" v={fmt(res.correlate.rLevels)} />
              <Row k="r sobre diferenças (o que conta)" v={fmt(res.correlate.rDiff)} />
              <Row k="IC (diferenças)" v={res.correlate.ciDiff ? `[${fmt(res.correlate.ciDiff[0])}, ${fmt(res.correlate.ciDiff[1])}]` : "—"} />
              <Row k="anos sobrepostos (N / N efetivo)" v={`${res.correlate.n} / ${res.correlate.nEff}`} />
              <Row k="Durbin-Watson (níveis)" v={fmt(res.correlate.dwLevels)} />
            </tbody>
          </table>

          <ul style={{ marginTop: 12, fontSize: 12, color: "#374151" }}>
            {res.correlate.avisos.map((a, i) => <li key={i}>{a}</li>)}
          </ul>

          <details style={{ marginTop: 8 }}>
            <summary style={{ cursor: "pointer", fontSize: 12 }}>Ver dados alinhados</summary>
            <pre style={{ fontSize: 11, overflow: "auto" }}>{JSON.stringify(res.aligned, null, 1)}</pre>
          </details>

          <div style={{ marginTop: 12, fontSize: 12, color: "#6b7280" }}>
            Fontes: {res.sources.map((s) => `${s.label} (${s.kind})`).join(" · ")}
          </div>
        </div>
      )}
    </div>
  );
}

function Picker({ label, value, onChange, series, q, onQ }: {
  label: string; value: string; onChange: (v: string) => void;
  series: CountrySerie[]; q: string; onQ: (v: string) => void;
}) {
  return (
    <label style={{ fontSize: 12 }}>
      {label}{" "}
      <input value={q} onChange={(e) => onQ(e.target.value)} placeholder="pesquisar…"
        style={{ display: "block", marginBottom: 4, padding: 6, minWidth: 260 }} />
      <select value={value} onChange={(e) => onChange(e.target.value)} style={{ padding: 6, minWidth: 260 }}>
        <option value="">— escolher —</option>
        {series.map((s) => <option key={s.id} value={s.id}>{s.label} · {s.source}</option>)}
      </select>
    </label>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return <tr><td style={{ padding: "2px 12px 2px 0", color: "#6b7280" }}>{k}</td><td style={{ fontWeight: 600 }}>{v}</td></tr>;
}
function fmt(n: number | null): string { return n == null || Number.isNaN(n) ? "—" : n.toFixed(3); }
