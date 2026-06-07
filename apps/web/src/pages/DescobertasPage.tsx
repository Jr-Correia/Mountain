import { useEffect, useState } from "react";
import { getDiscoveries } from "../api";
import type { DiscoveryRow } from "../types";

export function DescobertasPage() {
  const [rows, setRows] = useState<DiscoveryRow[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDiscoveries()
      .then(setRows)
      .catch((e) => setErr(String(e)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div style={{ padding: 24, maxWidth: 960 }}>
      <h1 style={{ fontSize: 20, fontWeight: 600 }}>Descobertas (loop auto-research)</h1>
      <p style={{ color: "#6b7280", fontSize: 13 }}>
        Pares país×ano que passaram o crivo estatístico (<code>correlate</code>) e Benjamini-Hochberg
        (família registada por corrida). São pistas — não veredictos causais.
      </p>

      {err && <div style={{ color: "#dc2626", marginBottom: 12 }}>{err}</div>}
      {loading && <div style={{ color: "#6b7280" }}>A carregar…</div>}

      {!loading && rows.length === 0 && !err && (
        <div style={{ color: "#6b7280", fontSize: 13 }}>
          Ainda não há descobertas. Corre <code>bun run loop:discovery</code> ou activa o scheduler.
        </div>
      )}

      {rows.length > 0 && (
        <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse", marginTop: 16 }}>
          <thead>
            <tr style={{ textAlign: "left", color: "#6b7280" }}>
              <th style={{ padding: "6px 8px" }}>Par</th>
              <th style={{ padding: "6px 8px" }}>r (Δ)</th>
              <th style={{ padding: "6px 8px" }}>q</th>
              <th style={{ padding: "6px 8px" }}>n</th>
              <th style={{ padding: "6px 8px" }}></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.id} style={{ borderTop: "1px solid #f3f4f6" }}>
                <td style={{ padding: "8px" }}>
                  <div style={{ fontWeight: 600 }}>{d.result?.xLabel ?? d.x_id}</div>
                  <div style={{ color: "#6b7280" }}>× {d.result?.yLabel ?? d.y_id}</div>
                </td>
                <td style={{ padding: "8px" }}>
                  {d.r_diff == null ? "—" : d.r_diff.toFixed(3)}
                </td>
                <td style={{ padding: "8px" }}>
                  {d.q_value == null ? "—" : d.q_value.toFixed(3)}
                </td>
                <td style={{ padding: "8px" }}>{d.n_obs ?? "—"}</td>
                <td style={{ padding: "8px" }}>
                  <a href={`/relacionar?x=${encodeURIComponent(d.x_id)}&y=${encodeURIComponent(d.y_id)}`}>
                    Abrir
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
