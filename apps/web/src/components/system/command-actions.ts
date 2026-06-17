export interface CommandAction {
  id: string;
  label: string;
  to: string;
  keywords?: string[];
}

export const DEFAULT_ACTIONS: CommandAction[] = [
  // Maven — Sala & fila operacional
  { id: "go-sala", label: "Ir para Sala", to: "/sala", keywords: ["comando", "cop", "centro", "maven", "operacional"] },
  { id: "go-sinais", label: "Ir para Sinais", to: "/sinais", keywords: ["centro", "alertas", "detecção", "anomalias", "corrupção"] },
  { id: "go-leads", label: "Ir para Leads", to: "/leads", keywords: ["cruzamentos", "internacional", "pistas", "sanções"] },
  { id: "go-perguntar", label: "Ir para Perguntar", to: "/perguntar", keywords: ["ask", "ia", "pergunta", "chat"] },
  { id: "go-pastas", label: "Ir para Pastas", to: "/pastas", keywords: ["investigação", "board", "guardados", "dossier"] },

  // Maven — análise
  { id: "go-bancada", label: "Ir para Bancada", to: "/bancada", keywords: ["análise", "séries", "workbench", "gráficos"] },
  { id: "go-lentes", label: "Ir para Lentes", to: "/lentes", keywords: ["audiência", "kpi", "perspetiva", "indicadores"] },
  { id: "go-descobertas", label: "Ir para Descobertas", to: "/descobertas", keywords: ["hipóteses", "estatístico", "loop", "correlação"] },
  { id: "go-relacionar", label: "Ir para Relacionar", to: "/relacionar", keywords: ["cruzar", "relate", "correlação", "variáveis"] },
  { id: "go-indicadores", label: "Ir para Indicadores", to: "/indicadores", keywords: ["ine", "eurostat", "séries", "estatística"] },
  { id: "go-catalogo", label: "Ir para Catálogo", to: "/catalogo", keywords: ["datasets", "fontes", "metadados", "ine"] },
  { id: "obj-entidades", label: "Objetos: Entidades", to: "/objetos/entidade", keywords: ["ontologia", "foundry", "objetos", "empresas"] },
  { id: "obj-contratos", label: "Objetos: Contratos", to: "/objetos/contrato", keywords: ["ontologia", "foundry", "objetos", "adjudicações"] },
  { id: "obj-municipios", label: "Objetos: Municípios", to: "/objetos/municipio", keywords: ["ontologia", "foundry", "objetos", "concelhos", "geografia"] },

  // Investigar
  { id: "go-entidades", label: "Ir para Entidades", to: "/entidades", keywords: ["empresas", "nif", "fornecedores"] },
  { id: "go-rede", label: "Ir para Rede 3D", to: "/rede", keywords: ["grafo", "network", "ligações", "3d"] },
  { id: "go-explorar", label: "Ir para Explorar", to: "/explorar", keywords: ["pesquisa", "contratos", "procurar"] },

  // Análise & dossiers
  { id: "go-situacao", label: "Ir para Situação", to: "/situacao", keywords: ["globo", "eventos", "mapa mundial"] },
  { id: "go-sociedade", label: "Ir para Sociedade", to: "/sociedade", keywords: ["cidadãos", "demografia"] },
  { id: "go-panorama", label: "Ir para Panorama", to: "/panorama", keywords: ["visão geral", "overview"] },
  { id: "go-historico", label: "Ir para Histórico", to: "/historico", keywords: ["máquina do tempo", "timeline", "cronologia"] },
  { id: "go-casos", label: "Ir para Casos", to: "/casos", keywords: ["judicial", "tribunal", "processos"] },
  { id: "go-integridade", label: "Ir para Integridade", to: "/integridade", keywords: ["transparência", "ética"] },
  { id: "go-comparar", label: "Ir para Comparar", to: "/comparar", keywords: ["benchmark", "lado a lado"] },

  // Estado & ingestão
  { id: "go-cobertura", label: "Ir para Cobertura & Estado", to: "/cobertura", keywords: ["estado", "cobertura", "fontes", "saúde", "ingestão", "mapa"] },
  { id: "go-estrategias", label: "Ir para Estratégias", to: "/estrategias", keywords: ["detetores", "regras", "sinais"] },
  { id: "go-fontes", label: "Ir para Fontes", to: "/fontes", keywords: ["saúde", "dados", "conectores"] },
];

export function filterActions(actions: CommandAction[], query: string): CommandAction[] {
  const q = query.trim().toLowerCase();
  if (!q) return actions;
  return actions.filter((a) => {
    const hay = [a.label, ...(a.keywords ?? [])].join(" ").toLowerCase();
    return hay.includes(q);
  });
}
