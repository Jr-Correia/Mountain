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
  mv_pair_totals: { description: "PRÉ-AGREGADO por par adjudicante↔adjudicatário (n contratos, total €, máx, ajuste direto). Usa para 'top fornecedores/pares' sem varrer contracts." },
  mv_authority_totals: { description: "PRÉ-AGREGADO por adjudicante (n, total €, ajuste, concentração em dezembro). Usa para agregações por entidade adjudicante." },
  mv_authority_cpv: { description: "PRÉ-AGREGADO por adjudicante: contratos ≥50k sem CPV válido." },
  mv_geo_contractor: { description: "PRÉ-AGREGADO por zona×fornecedor (n, total €) — monopólio territorial." },
};

export function annotationFor(table: string): TableAnnotation | undefined {
  return ANNOTATIONS[table];
}
