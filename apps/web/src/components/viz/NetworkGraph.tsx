import { useMemo, useRef } from "react";
import { Cosmograph } from "@cosmograph/react";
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
 * Dados passados diretamente (síncrono) — evita a corrida do prepareCosmographData.
 */
export function NetworkGraph({ data, onNodeClick, className = "" }: NetworkGraphProps) {
  const idsRef = useRef<string[]>([]);
  const onClickRef = useRef(onNodeClick);
  onClickRef.current = onNodeClick;

  const { points, links } = useMemo(() => {
    const pts = data.nodes.map((n) => ({
      id: n.id,
      label: n.label,
      sector: n.flagged ? FLAG_SECTOR : n.sector,
      size: sizeOf(n.value),
    }));
    idsRef.current = pts.map((p) => p.id);
    return { points: pts, links: data.links.map((l) => ({ source: l.source, target: l.target })) };
  }, [data]);

  if (data.nodes.length === 0) {
    return <div className={`grid h-full w-full place-items-center text-sm text-muted ${className}`}>a montar a rede…</div>;
  }

  return (
    <div className={`h-full w-full ${className}`}>
      <Cosmograph
        points={points}
        links={links}
        pointIdBy="id"
        pointColorBy="sector"
        pointSizeBy="size"
        pointLabelBy="label"
        linkSourceBy="source"
        linkTargetsBy={["target"]}
        backgroundColor="#0a0c10"
        linkColor="rgba(130,140,160,0.16)"
        linkWidth={0.25}
        showDynamicLabels={false}
        showTopLabels
        hoveredPointCursor="pointer"
        onClick={(index?: number) => {
          if (typeof index === "number") {
            const id = idsRef.current[index];
            if (id) onClickRef.current?.(id);
          }
        }}
      />
    </div>
  );
}
