export interface TableAnnotation {
  description: string;
  /** Colunas categóricas de baixa cardinalidade — seguras para enumerar via pg_stats. */
  categorical?: string[];
}

/** Anotações curadas (semântica que o information_schema não dá). Manter em dia com docs/data-catalog.md. */
export const ANNOTATIONS: Record<string, TableAnnotation> = {
  contracts: { description: "Contratos públicos (BASE/IMPIC).", categorical: ["procedure_type", "contract_type", "source"] },
  entities: { description: "Entidades (adjudicantes + adjudicatários).", categorical: ["country_code"] },
  events: { description: "Eventos/catástrofes (IPMA/GDACS/Fogos + históricos).", categorical: ["type", "severity", "source", "district"] },
  audit_reports: { description: "Relatórios/auditorias do Tribunal de Contas.", categorical: ["category"] },
  governments: { description: "Governos constitucionais (quem governava o país e quando).", categorical: ["pm"] },
  parliament_initiatives: { description: "Iniciativas legislativas da Assembleia da República.", categorical: ["type", "author_party", "status"] },
  jurisprudence: { description: "Acórdãos de tribunais superiores (corrupção/peculato/…).", categorical: ["court"] },
  mandates: { description: "Mandatos autárquicos (quem presidia à câmara e quando).", categorical: ["party"] },
  cases: { description: "Casos catalogados (corrupção/política).", categorical: ["status"] },
};

export function annotationFor(table: string): TableAnnotation | undefined {
  return ANNOTATIONS[table];
}
