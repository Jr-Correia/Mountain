export interface Amendment {
  id: string;
  contractId: string;
  reason: string | null;
  actType: string | null;
  amendmentDate: string | null; // "YYYY-MM-DD"
  publicationDate: string | null;
  alteredPrice: number | null;
  executionDeadline: number | null; // dias
  year: number | null;
  raw: unknown;
}
