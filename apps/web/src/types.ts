export interface Contract {
  id: string;
  publicationDate: string | null;
  procedureType: string | null;
  contractingAuthority: string | null;
  contractor: string | null;
  objectDescription: string | null;
  valueEur: number | null;
}
export interface SearchResult { items: Contract[]; total: number; limit: number; offset: number; }
export interface ProcedureStat { procedure_type: string; count: number; total_value: number; }
