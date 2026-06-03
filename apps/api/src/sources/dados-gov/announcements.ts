import type { Announcement } from "../../domain/announcement";
import type { RecordSource } from "../../ingest";
import { parseDate } from "../base-gov/parse";
import { resolveResourceUrl } from "./client";

const DATASET = "contratos-publicos-portal-base-impic-anuncios-de-2012-a-2026";

export interface DadosGovRawAnnouncement {
  nAnuncio?: string;
  IdIncm?: string | number;
  dataPublicacao?: string;
  nifEntidade?: string;
  designacaoEntidade?: string;
  descricaoAnuncio?: string;
  url?: string;
  tipoActo?: string;
  modeloAnuncio?: string;
  PrecoBase?: string | number;
  PrazoPropostas?: number | string;
  DataLimitePropostas?: string;
  Ano?: number | string;
  [k: string]: unknown;
}

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function parseAnnouncement(raw: DadosGovRawAnnouncement): Announcement {
  const id = raw.IdIncm != null && raw.IdIncm !== "" ? String(raw.IdIncm) : `an-${raw.nAnuncio ?? ""}`;
  return {
    id,
    nAnuncio: raw.nAnuncio ?? null,
    entityNif: raw.nifEntidade ?? null,
    entityName: raw.designacaoEntidade ?? null,
    description: raw.descricaoAnuncio ?? null,
    typeAct: raw.tipoActo ?? null,
    procedureModel: raw.modeloAnuncio ?? null,
    basePrice: num(raw.PrecoBase),
    submissionDeadlineDays: num(raw.PrazoPropostas),
    publicationDate: parseDate(raw.dataPublicacao ? String(raw.dataPublicacao).trim() : null),
    deadlineDate: parseDate(raw.DataLimitePropostas ? String(raw.DataLimitePropostas).trim() : null),
    year: typeof raw.Ano === "number" ? raw.Ano : raw.Ano != null ? Number(raw.Ano) || null : null,
    url: raw.url ?? null,
    raw,
  };
}

/** Fonte real: anúncios de procedimento por ano (JSON do dados.gov.pt / IMPIC). */
export function dadosGovAnnouncementsSource(year: number): RecordSource {
  return {
    async *records() {
      const url = await resolveResourceUrl(DATASET, new RegExp(`anuncios${year}\\.json$`, "i"));
      const res = await fetch(url);
      if (!res.ok) throw new Error(`dados.gov.pt anúncios ${year}: HTTP ${res.status}`);
      const arr = (await res.json()) as DadosGovRawAnnouncement[];
      for (const r of arr) yield r;
    },
  };
}
