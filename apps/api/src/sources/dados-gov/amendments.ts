import type { Amendment } from "../../domain/amendment";
import type { RecordSource } from "../../ingest";
import { parseDate } from "../base-gov/parse";
import { resolveResourceUrl } from "./client";

const DATASET = "contratos-publicos-portal-base-impic-modificacoes-contratuais-de-2012-a-2026";

export interface DadosGovRawAmendment {
  idcontrato?: string | number;
  modifContratoFundamento?: string;
  modifContratoTipoAto?: string;
  modifContratoData?: string;
  modifContratoPrecoAlterado?: number | string;
  modifPrazoExecucao?: string;
  modifDataPublicacao?: string;
  Ano?: number | string;
  [k: string]: unknown;
}

/** Datas vêm como "DD/MM/YYYY HH:MM:SS" → só a parte da data (formato europeu). */
function parseDateTime(s: string | undefined | null): string | null {
  if (!s) return null;
  return parseDate(String(s).trim().split(" ")[0]);
}

function hashId(parts: (string | number | null | undefined)[]): string {
  const str = parts.join("|");
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return "mod-" + (h >>> 0).toString(36);
}

export function parseAmendment(raw: DadosGovRawAmendment): Amendment {
  const cid = raw.idcontrato != null ? String(raw.idcontrato) : "";
  const price = typeof raw.modifContratoPrecoAlterado === "number"
    ? raw.modifContratoPrecoAlterado
    : raw.modifContratoPrecoAlterado != null && raw.modifContratoPrecoAlterado !== ""
      ? Number(raw.modifContratoPrecoAlterado) || null
      : null;
  return {
    id: hashId([cid, raw.modifContratoData, price, (raw.modifContratoFundamento ?? "").slice(0, 40)]),
    contractId: cid,
    reason: raw.modifContratoFundamento ?? null,
    actType: raw.modifContratoTipoAto ?? null,
    amendmentDate: parseDateTime(raw.modifContratoData),
    publicationDate: parseDateTime(raw.modifDataPublicacao),
    alteredPrice: price,
    executionDeadline: raw.modifPrazoExecucao ? Number(raw.modifPrazoExecucao) || null : null,
    year: typeof raw.Ano === "number" ? raw.Ano : raw.Ano != null ? Number(raw.Ano) || null : null,
    raw,
  };
}

/** Fonte real: modificações contratuais por ano (JSON do dados.gov.pt / IMPIC). */
export function dadosGovAmendmentsSource(year: number): RecordSource {
  return {
    async *records() {
      const url = await resolveResourceUrl(DATASET, new RegExp(`modcontrats${year}\\.json$`, "i"));
      const res = await fetch(url);
      if (!res.ok) throw new Error(`dados.gov.pt modificações ${year}: HTTP ${res.status}`);
      const arr = (await res.json()) as DadosGovRawAmendment[];
      for (const r of arr) yield r;
    },
  };
}
