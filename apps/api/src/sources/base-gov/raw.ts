// NOTA: estes nomes de campo são uma hipótese; serão confirmados/ajustados
// contra o export real do BASE.gov.pt (ver Task 4 do plano). É o ÚNICO sítio
// específico da fonte.
export interface BaseGovRawContract {
  idcontrato?: string | number;
  dataPublicacao?: string;
  dataCelebracaoContrato?: string;
  tipoContrato?: string;
  tipoprocedimento?: string;
  adjudicante?: string;
  adjudicatarios?: string;
  objectoContrato?: string;
  cpv?: string;
  precoContratual?: string;
  localExecucao?: string;
  [k: string]: unknown;
}
