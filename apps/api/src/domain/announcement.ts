export interface Announcement {
  id: string;
  nAnuncio: string | null;
  entityNif: string | null;
  entityName: string | null;
  description: string | null;
  typeAct: string | null;
  procedureModel: string | null;
  basePrice: number | null;
  submissionDeadlineDays: number | null;
  publicationDate: string | null;
  deadlineDate: string | null;
  year: number | null;
  url: string | null;
  raw: unknown;
}
