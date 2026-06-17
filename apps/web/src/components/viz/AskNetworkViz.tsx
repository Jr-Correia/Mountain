import { Net2D, type Net2DLink, type Net2DNode } from "./Net2D";

/** Adapta viz Ask `{ nodes, links }` para Net2D (cap 80 nós). */
export function AskNetworkViz({ data }: { data: unknown }) {
  const raw = data as { nodes?: { id: string; label?: string; type?: string; value?: number }[]; links?: Net2DLink[] };
  const nodes: Net2DNode[] = (raw?.nodes ?? []).slice(0, 80).map((n) => ({
    id: n.id,
    label: n.label ?? n.id,
    type: n.type === "entidade" ? "entidade" : "empresa",
    value: n.value ?? 1,
  }));
  const links = raw?.links ?? [];
  if (!nodes.length) return <p className="text-sm text-muted">Sem nós na rede.</p>;
  return (
    <div style={{ height: 260, borderRadius: 8, overflow: "hidden", border: "1px solid var(--line, #262c38)" }}>
      <Net2D nodes={nodes} links={links} />
    </div>
  );
}
