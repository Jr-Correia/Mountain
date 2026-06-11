export interface CommandAction {
  id: string;
  label: string;
  to: string;
  keywords?: string[];
}

export const DEFAULT_ACTIONS: CommandAction[] = [
  { id: "go-sinais", label: "Ir para Sinais", to: "/", keywords: ["centro", "alertas"] },
  { id: "go-entidades", label: "Ir para Entidades", to: "/entidades", keywords: ["empresas", "nif"] },
  { id: "obj-entidades", label: "Objetos: Entidades", to: "/objetos/entidade", keywords: ["ontologia", "foundry", "objetos"] },
  { id: "obj-contratos", label: "Objetos: Contratos", to: "/objetos/contrato", keywords: ["ontologia", "foundry", "objetos"] },
  { id: "obj-municipios", label: "Objetos: Municípios", to: "/objetos/municipio", keywords: ["ontologia", "foundry", "objetos", "concelhos"] },
  { id: "go-rede", label: "Ir para Rede 3D", to: "/rede", keywords: ["grafo", "network", "ligações"] },
  { id: "go-explorar", label: "Ir para Explorar", to: "/explorar", keywords: ["pesquisa", "contratos"] },
  { id: "go-situacao", label: "Ir para Situação", to: "/situacao" },
  { id: "go-sociedade", label: "Ir para Sociedade", to: "/sociedade" },
  { id: "go-panorama", label: "Ir para Panorama", to: "/panorama" },
  { id: "go-historico", label: "Ir para Histórico", to: "/historico", keywords: ["máquina do tempo"] },
  { id: "go-casos", label: "Ir para Casos", to: "/casos" },
  { id: "go-integridade", label: "Ir para Integridade", to: "/integridade" },
  { id: "go-comparar", label: "Ir para Comparar", to: "/comparar" },
  { id: "go-cobertura", label: "Ir para Cobertura & Estado", to: "/cobertura", keywords: ["estado", "cobertura", "fontes", "saúde", "ingestão", "mapa"] },
  { id: "go-estrategias", label: "Ir para Estratégias", to: "/estrategias", keywords: ["ingestão", "cobertura"] },
  { id: "go-fontes", label: "Ir para Fontes", to: "/fontes", keywords: ["saúde", "dados"] },
];

export function filterActions(actions: CommandAction[], query: string): CommandAction[] {
  const q = query.trim().toLowerCase();
  if (!q) return actions;
  return actions.filter((a) => {
    const hay = [a.label, ...(a.keywords ?? [])].join(" ").toLowerCase();
    return hay.includes(q);
  });
}
