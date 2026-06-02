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
 * de milhares de nós, animada, sem bloquear o browser.
 *
 * Duas armadilhas resolvidas aqui:
 *  1) O Cosmograph mede o container UMA vez ao iniciar; se aí tiver altura 0 (flex
 *     por assentar), o canvas fica preso a 0px e a rede some. → só montamos depois
 *     de um ResizeObserver confirmar altura > 0.
 *  2) Os dados têm de passar pelo prepareCosmographData (cria as tabelas DuckDB que
 *     o Cosmograph lê); arrays crus renderizam um canvas vazio.
 */
export function NetworkGraph({ data, onNodeClick, className = "" }: NetworkGraphProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const idsRef = useRef<string[]>([]);
  const cosmoRef = useRef<{ fitView?: (duration?: number) => void } | null>(null);
  const onClickRef = useRef(onNodeClick);
  onClickRef.current = onNodeClick;
  const fit = () => { try { cosmoRef.current?.fitView?.(400); } catch { /* instância já removida */ } };

  // (1) só fica "ready" quando o container tem dimensão real
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const check = () => { if (el.clientHeight > 0 && el.clientWidth > 0) setReady(true); };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // (2) prepara os dados (DuckDB) só depois de haver dimensão + dados
  useEffect(() => {
    if (!ready || data.nodes.length === 0) { setConfig(null); return; }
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
          onSimulationEnd: fit,
          onClick: (index?: number) => {
            if (typeof index === "number") {
              const id = idsRef.current[index];
              if (id) onClickRef.current?.(id);
            }
          },
        });
        // enquadra a câmara assim que o canvas tiver dados (e quando a sim. assenta)
        setTimeout(fit, 1500);
        setTimeout(fit, 4000);
      })
      .catch((e) => console.error("Cosmograph: falha a preparar os dados:", e));

    return () => { alive = false; };
  }, [ready, data]);

  return (
    <div ref={wrapRef} className={`relative h-full w-full ${className}`}>
      {config ? (
        <Cosmograph {...config} ref={cosmoRef as never} />
      ) : (
        <div className="grid h-full w-full place-items-center text-sm text-muted">a montar a rede…</div>
      )}
    </div>
  );
}
