import type { Contract } from "../../domain/contract";
import type { BaseGovRawContract } from "./raw";

export function parseEuroAmount(s: string | undefined | null): number | null {
  if (s == null) return null;
  const cleaned = String(s).replace(/[€\s]/g, "").replace(/\./g, "").replace(",", ".");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseDate(s: string | undefined | null): string | null {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

export function extractNif(s: string | undefined | null): string | null {
  if (!s) return null;
  const m = String(s).match(/\b(\d{9})\b/);
  return m ? m[1] : null;
}

export function parseBaseContract(raw: BaseGovRawContract): Contract {
  return {
    id: raw.idcontrato != null ? String(raw.idcontrato) : "",
    source: "base.gov.pt",
    publicationDate: parseDate(raw.dataPublicacao),
    signingDate: parseDate(raw.dataCelebracaoContrato),
    contractType: raw.tipoContrato ?? null,
    procedureType: raw.tipoprocedimento ?? null,
    contractingAuthority: raw.adjudicante ?? null,
    contractingAuthorityNif: extractNif(raw.adjudicante),
    contractor: raw.adjudicatarios ?? null,
    contractorNif: extractNif(raw.adjudicatarios),
    objectDescription: raw.objectoContrato ?? null,
    cpv: raw.cpv ?? null,
    valueEur: parseEuroAmount(raw.precoContratual),
    executionLocation: raw.localExecucao ?? null,
    raw,
  };
}
