export interface Contract {
  id: string;
  source?: string;
  publicationDate: string | null;
  signingDate?: string | null;
  procedureType: string | null;
  contractType?: string | null;
  contractingAuthority: string | null;
  contractingAuthorityNif?: string | null;
  contractor: string | null;
  contractorNif?: string | null;
  objectDescription: string | null;
  cpv?: string | null;
  valueEur: number | null;
  executionLocation?: string | null;
  raw?: unknown;
}
export interface SearchResult { items: Contract[]; total: number; limit: number; offset: number; }
export interface ProcedureStat { procedure_type: string; count: number; total_value: number; }
