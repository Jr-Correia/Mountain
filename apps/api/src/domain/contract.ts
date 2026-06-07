export interface Contract {
  id: string;
  source: string;
  publicationDate: string | null; // "YYYY-MM-DD"
  signingDate: string | null;
  adjudicationDate?: string | null; // data de decisão de adjudicação
  contractType: string | null;
  procedureType: string | null;
  contractingAuthority: string | null;
  contractingAuthorityNif: string | null;
  contractor: string | null;
  contractorNif: string | null;
  objectDescription: string | null;
  cpv: string | null;
  valueEur: number | null;
  finalValueEur?: number | null;
  priceChangeReason?: string | null;
  executionLocation: string | null;
  geocod?: string | null;
  raw: unknown;
}
