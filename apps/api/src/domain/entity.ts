export interface Entity {
  id: string; // estável: "nif:<nif>" se NIF válido, senão "name:<hash>"
  nif: string | null; // null quando a fonte traz "-" (tipicamente entidades estrangeiras)
  name: string;
  countryCode: string | null;
  country: string | null;
  numContracts: number;
  asContractorCount: number; // nº de contratos como adjudicatário
  asContractorValue: number; // valor total contratado como adjudicatário (€)
  asAuthorityCount: number; // nº de contratos como adjudicante
  asAuthorityValue: number; // valor total como adjudicante (€)
  source: string;
  raw: unknown;
}
