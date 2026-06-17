// Painel central da Sala — timeline político (M3) + mapa geo da fila.
import { useEffect, useState } from "react";
import { getQueueGeo } from "../../api";
import type { QueueGeoBucket } from "../../types";
import { Panel } from "../system/Panel";
import { PoliticalScrubber } from "./PoliticalScrubber";
import { QueueGeoMap } from "./QueueGeoMap";

export interface SalaContextPanelProps {
  selectedGeocod?: string | null;
  onGeocodSelect?: (geocod: string) => void;
  onDateRangeChange?: (from: string, to: string) => void;
}

function isGeoUnavailable(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes("404") || msg.includes("501");
}

export function SalaContextPanel({ selectedGeocod, onGeocodSelect, onDateRangeChange }: SalaContextPanelProps) {
  const [buckets, setBuckets] = useState<QueueGeoBucket[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErr(null);
    setUnavailable(false);

    getQueueGeo()
      .then((rows) => {
        if (cancelled) return;
        setBuckets(rows);
      })
      .catch((e) => {
        if (cancelled) return;
        if (isGeoUnavailable(e)) {
          setBuckets([]);
          setUnavailable(true);
        } else {
          setErr(e instanceof Error ? e.message : String(e));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, []);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, height: "100%", minHeight: 0 }}>
      <Panel title="Timeline político" pad>
        <PoliticalScrubber onDateRangeChange={onDateRangeChange} />
      </Panel>

      <Panel title="Mapa da fila" pad style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
        {loading && (
          <div style={{ fontSize: 12, color: "#9ca3af", padding: 12 }}>A carregar mapa geo…</div>
        )}
        {!loading && err && (
          <div style={{ fontSize: 12, color: "#f87171", padding: 12 }}>{err}</div>
        )}
        {!loading && !err && unavailable && (
          <div style={{ fontSize: 12, color: "#9ca3af", padding: 12, border: "1px dashed #374151", borderRadius: 8 }}>
            Mapa geo indisponível — endpoint <code>/queue/geo</code> ainda não activo (Track A2).
            A fila funciona; o filtro por concelho ficará disponível quando a API estiver pronta.
          </div>
        )}
        {!loading && !err && !unavailable && buckets && (
          <QueueGeoMap
            buckets={buckets}
            selectedGeocod={selectedGeocod}
            onGeocodSelect={onGeocodSelect}
            height={420}
          />
        )}
      </Panel>
    </div>
  );
}
