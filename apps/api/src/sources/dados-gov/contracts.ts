import * as XLSX from "xlsx";
import type { Contract } from "../../domain/contract";
import { extractNif } from "../base-gov/parse";
import { resolveResourceUrl } from "./client";
import type { RecordSource } from "../../ingest";

const DATASET = "contratos-publicos-portal-base-impic-contratos-de-2012-a-2026";

/** Registo cru de uma linha do XLSX `contratos{ano}.xlsx` (IMPIC / dados.gov.pt). */
export interface DadosGovRawContract {
  idcontrato?: string;
  tipoContrato?: string;
  tipoprocedimento?: string;
  objectoContrato?: string;
  adjudicante?: string;
  adjudicatarios?: string;
  dataPublicacao?: string;
  dataCelebracaoContrato?: string;
  precoContratual?: string;
  PrecoTotalEfetivo?: string;
  CPV?: string;
  LocalExecucao?: string;
  fundamentAjusteDireto?: string;
  [k: string]: unknown;
}

/** Datas vêm em formato US "M/D/YY" ou "M/D/YYYY" → "YYYY-MM-DD". */
export function parseUsDate(s: string | undefined | null): string | null {
  if (!s) return null;
  const t = String(s).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  let [, mo, d, y] = m;
  if (y.length === 2) y = "20" + y;
  return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/** Números em formato US: "9000.00" ou "1,234,567.89" → número. */
export function parseUsNumber(v: unknown): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const cleaned = String(v).replace(/[€\s]/g, "").replace(/,/g, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseDadosGovContract(raw: DadosGovRawContract): Contract {
  const finalRaw = parseUsNumber(raw.PrecoTotalEfetivo);
  return {
    id: raw.idcontrato != null ? String(raw.idcontrato) : "",
    source: "dados.gov.pt/portal-base",
    publicationDate: parseUsDate(raw.dataPublicacao),
    signingDate: parseUsDate(raw.dataCelebracaoContrato),
    adjudicationDate: parseUsDate(raw.dataDecisaoAdjudicacao as string | undefined),
    contractType: raw.tipoContrato ?? null,
    procedureType: raw.tipoprocedimento ?? null,
    contractingAuthority: raw.adjudicante ?? null,
    contractingAuthorityNif: extractNif(raw.adjudicante),
    contractor: raw.adjudicatarios ?? null,
    contractorNif: extractNif(raw.adjudicatarios),
    objectDescription: raw.objectoContrato ?? null,
    cpv: raw.CPV ?? null,
    valueEur: parseUsNumber(raw.precoContratual),
    // PrecoTotalEfetivo é frequentemente "0.00" enquanto o contrato decorre — só conta se > 0.
    finalValueEur: finalRaw && finalRaw > 0 ? finalRaw : null,
    executionLocation: raw.LocalExecucao ?? null,
    raw,
  };
}

/**
 * Fonte real: contratos públicos nacionais (todos os setores) do Portal BASE,
 * por ano, via o XLSX publicado pelo IMPIC no dados.gov.pt.
 * Resolve o recurso `contratos{ano}.xlsx` mais recente e percorre as linhas.
 * Nota: lê o ficheiro inteiro em memória (dezenas de MB / centenas de milhar de linhas).
 */
export function dadosGovContractsSource(year: number): RecordSource {
  return {
    async *records() {
      const url = await resolveResourceUrl(DATASET, new RegExp(`contratos${year}\\.xlsx$`, "i"));
      const res = await fetch(url);
      if (!res.ok) throw new Error(`dados.gov.pt contratos ${year}: HTTP ${res.status}`);
      const buf = new Uint8Array(await res.arrayBuffer());
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<DadosGovRawContract>(ws, { defval: null, raw: false });
      for (const r of rows) yield r;
    },
  };
}
