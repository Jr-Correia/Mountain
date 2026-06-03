import type { Entity } from "../../domain/entity";
import type { RecordSource } from "../../ingest";
import { resolveResourceUrl } from "./client";

/** Registo cru do `entidades.json` do IMPIC (dados.gov.pt / Portal BASE). */
export interface DadosGovRawEntity {
  nifEntidade?: string;
  desigEntidade?: string;
  numContratos?: number;
  totAdjudicatario?: number;
  totValorContratIni?: number;
  totAdjudicante?: number;
  totAdjudicanteValorContratIni?: number;
  descPais?: string;
  AliasPais?: string;
  [k: string]: unknown;
}

const DATASET = "contratos-publicos-portal-base-impic-entidades";

/** NIF português: 9 dígitos. A fonte usa "-" para entidades sem NIF (estrangeiras). */
function normalizeNif(s: string | undefined | null): string | null {
  if (!s) return null;
  const m = String(s).match(/\b(\d{9})\b/);
  return m ? m[1] : null;
}

function hashStr(s: string): string {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function parseDadosGovEntity(raw: DadosGovRawEntity): Entity {
  const nif = normalizeNif(raw.nifEntidade);
  const name = (raw.desigEntidade ?? "").trim();
  const country = (raw.descPais ?? "").trim() || null;
  const id = nif ? `nif:${nif}` : `name:${hashStr(`${name}|${country ?? ""}`)}`;
  return {
    id,
    nif,
    name,
    countryCode: (raw.AliasPais ?? "").trim() || null,
    country,
    numContracts: num(raw.numContratos),
    asContractorCount: num(raw.totAdjudicatario),
    asContractorValue: num(raw.totValorContratIni),
    asAuthorityCount: num(raw.totAdjudicante),
    asAuthorityValue: num(raw.totAdjudicanteValorContratIni),
    source: "dados.gov.pt/portal-base",
    raw,
  };
}

/**
 * Fonte real: lista de entidades do Portal BASE (IMPIC), via dados.gov.pt.
 * Resolve o recurso `entidades.json` mais recente (o URL tem timestamp que muda
 * semanalmente) e percorre o array.
 */
export function dadosGovEntitiesSource(): RecordSource {
  return {
    async *records() {
      const url = await resolveResourceUrl(DATASET, /entidades\.json$/i);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`dados.gov.pt entidades: HTTP ${res.status}`);
      const arr = (await res.json()) as DadosGovRawEntity[];
      for (const r of arr) yield r;
    },
  };
}
