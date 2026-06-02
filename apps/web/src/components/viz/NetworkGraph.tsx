import { useEffect, useRef, useState } from "react";
import { Cosmograph, prepareCosmographData } from "@cosmograph/react";
import type { ExploreGraph } from "../../api";

export interface NetworkGraphProps {
  data: ExploreGraph;
  onNodeClick?: (id: string) => void;
  className?: string;
}

const FLAG_SECTOR = "⚠ Sob atenção";
const sizeOf = (value: number) => Math.max(2, (Math.log10(value + 1) - 2) * 3.2);

/**
 * Rede em GPU (Cosmograph): simulação de força na placa gráfica — desenha dezenas
 * de milhares de nós, animada, sem bloquear o browser (o que o Sigma/CPU não fazia).
 * Cor por setor (paleta categórica do Cosmograph); tamanho por valor; rótulos nos hubs.
 */
export function NetworkGraph({ data, onNodeClick, className = "" }: NetworkGraphProps) {
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const idsRef = useRef<string[]>([]);

  useEffect(() => {
    if (data.nodes.length === 0) { setConfig(null); return; }
    let alive = true;

    const points = data.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      sector: n.flagged ? FLAG_SECTOR : n.sector,
      size: sizeOf(n.value),
    }));
    const links = data.links.map((l) => ({ source: l.source, target: l.target }));
    idsRef.current = points.map((p) => p.id);

    prepareCosmographData(
      {
        points: { pointIdBy: "id", pointColorBy: "sector", pointSizeBy: "size", pointLabelBy: "label" },
        links: { linkSourceBy: "source", linkTargetsBy: ["target"] },
      },
      points,
      links,
    )
      .then((res) => {
        if (!alive || !res) return;
        setConfig({
          ...res.cosmographConfig,
          points: res.points,
          links: res.links,
          backgroundColor: "#0a0c10",
          linkColor: "rgba(130,140,160,0.16)",
          linkWidth: 0.25,
          showDynamicLabels: false,
          showTopLabels: true,
          hoveredPointCursor: "pointer",
          onClick: (point?: { id?: string; index?: number }) => {
            const id = point?.id ?? (typeof point?.index === "number" ? idsRef.current[point.index] : undefined);
            if (id) onNodeClick?.(String(id));
          },
        });
      })
      .catch((e) => console.error("Cosmograph: falha a preparar os dados:", e));

    return () => { alive = false; };
  }, [data, onNodeClick]);

  if (!config) {
    return <div className={`grid h-full w-full place-items-center text-sm text-muted ${className}`}>a montar a rede…</div>;
  }
  return (
    <div className={`h-full w-full ${className}`}>
      <Cosmograph {...config} />
    </div>
  );
}
