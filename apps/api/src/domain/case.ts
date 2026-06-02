/**
 * Tipos de domínio — Pilar P6: Catálogo de Casos.
 *
 * NOTA ÉTICA: Estes casos envolvem pessoas reais e processos judiciais em curso
 * ou concluídos. A plataforma regista o ESTADO PROCESSUAL público e mediático,
 * não emite veredictos. Toda a linguagem deve preservar a presunção de inocência.
 */

/** Referência de fonte pública (ex. Wikipedia, Público, CM). */
export interface CaseSource {
  title: string;
  url: string;
}

/**
 * Status judicial possíveis.
 * "investigação"  — inquérito/DCIAP em curso
 * "acusação"      — despacho de acusação deduzido
 * "julgamento"    — processo em audiência de julgamento
 * "condenação"    — decisão condenatória (pode estar em recurso)
 * "absolvição"    — absolvição (pode estar em recurso)
 * "arquivado"     — processo arquivado pelo MP ou tribunal
 */
export type CaseStatus =
  | "investigação"
  | "acusação"
  | "julgamento"
  | "condenação"
  | "absolvição"
  | "arquivado";

/**
 * Snapshot do contexto de poder vigente no início do caso.
 * Devolvido pelo enriquecimento com whoGoverned().
 */
export interface CaseGovernedBy {
  number: number;
  name: string;
  pm: string;
  parties: string[];
}

/** Representação completa de um caso — contrato JSON para o frontend. */
export interface Case {
  id: string;
  name: string;
  summary: string | null;
  startDate: string;          // "YYYY-MM-DD" — já formatado no SQL
  endDate: string | null;     // "YYYY-MM-DD" ou null (caso em curso)
  status: CaseStatus;
  tags: string[];
  entities: string[];         // empresas / organismos
  politicians: string[];      // figuras públicas (arguidos ou visados)
  parties: string[];
  amountEur: number | null;   // valor alegadamente envolvido; null se desconhecido
  sources: CaseSource[];
  governedBy: CaseGovernedBy | null; // quem governava no início do caso
}
