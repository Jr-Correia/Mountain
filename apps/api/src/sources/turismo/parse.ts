/**
 * Mapper PURO (zero IO, zero rede, zero BD) para os datasets do Turismo de Portugal
 * (ArcGIS Hub). Converte os `attributes` de uma feature ArcGIS numa linha de
 * tourism_establishments, segundo uma config por dataset (`TurismoDatasetConfig`)
 * que aponta os nomes REAIS dos campos ArcGIS (verificados ao vivo 2026-06-05).
 *
 * Só importa de src/utils (parse-num) — mantém-se livre de dependências de BD para
 * poder ser testado isoladamente com fixtures reais.
 *
 * Nomes de campos reais por dataset (do feed DCAT + metadata ArcGIS Hub):
 *   Alojamento Local (OpenData_AL/6):  NrRNAL, Denominacao, Modalidade, Concelho, Distrito, LatLong, ...
 *   Empreend. Turísticos (ET_Existentes/0): RNET, Denominacao, Situacao, Concelho, Distrito, LatLong, ...
 *   Agências Viagens (OpenData_AVT/9): NrRNAVT, Denominacao, Concelho, Distrito, LatLong, ...
 *   Casinos (OpenData_Casinos/10):     Denominacao, EntidadeExploradora, Concelho, Distrito, LatLong, ...
 *   Bingos (OpenData_Bingos/11):       Denominacao, EntidadeExploradora, Concelho, Distrito, LatLong, ...
 */

import { parseNum } from "../../utils/parse-num";

// ── tipo de domínio (espelha a linha de tourism_establishments) ─────────────────

export type TurismoKind =
  | "alojamento-local"
  | "empreendimento"
  | "agencia-viagens"
  | "casino"
  | "bingo"
  | "outro";

export interface TourismEstablishment {
  id: string;
  kind: TurismoKind;
  name: string | null;
  registrationNum: string | null;
  municipality: string | null;
  district: string | null;
  nif: string | null;
  lat: number | null;
  lng: number | null;
  status: string | null;
  raw: Record<string, unknown>;
}

// ── config por dataset ──────────────────────────────────────────────────────────

export interface TurismoDatasetConfig {
  /** kind do domínio que este dataset alimenta. */
  kind: TurismoKind;
  /** Campos ArcGIS (por ordem de preferência) para cada coluna do domínio. */
  nameFields: string[];
  registrationFields?: string[];
  municipalityFields?: string[];
  districtFields?: string[];
  nifFields?: string[];
  statusFields?: string[];
  /** Campo string "lat ; lng" (ex: "40,75 ; -8,39") — decimais por vírgula. */
  latLongField?: string;
  /** Campo do objectid ArcGIS para fallback de id (default "OBJECTID"). */
  objectIdField?: string;
}

// ── helpers puros ───────────────────────────────────────────────────────────────

function clean(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s && s !== "null" && s !== "N/D" && s !== "-" ? s : null;
}

/** Primeiro campo não-vazio de uma lista de candidatos. */
function pick(attrs: Record<string, unknown>, fields: string[] | undefined): string | null {
  for (const f of fields ?? []) {
    const v = clean(attrs[f]);
    if (v != null) return v;
  }
  return null;
}

/**
 * Parse de um campo "LatLong" no formato "lat ; lng" com decimais por vírgula
 * (ex: "40,75017921 ; -8,39845223"). Devolve [lat, lng] em WGS84 ou nulls.
 * Aceita também separador "," entre os dois números desde que os decimais usem ".".
 */
export function parseLatLongField(
  raw: unknown,
): { lat: number | null; lng: number | null } {
  const s = clean(raw);
  if (!s) return { lat: null, lng: null };

  // Caso canónico TdP: "<lat> ; <lng>" com vírgula decimal.
  if (s.includes(";")) {
    const [a, b] = s.split(";");
    return { lat: parseNum(a), lng: parseNum(b) };
  }
  // Fallback: "<lat>, <lng>" com ponto decimal (vírgula como separador de campo).
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(s);
  if (m) return { lat: Number(m[1]), lng: Number(m[2]) };

  return { lat: null, lng: null };
}

/** Valida que lat/lng caem dentro de Portugal continental + ilhas (caixa larga). */
export function isPlausiblePtCoord(lat: number | null, lng: number | null): boolean {
  if (lat == null || lng == null) return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  // Continente + Açores + Madeira: lat 32–43, lng -32–-6.
  return lat >= 30 && lat <= 43 && lng >= -33 && lng <= -5;
}

/**
 * Extrai NIF/NIPC (9 dígitos) de um valor, se presente e plausível.
 * A maioria dos datasets TdP NÃO traz NIF — devolve null nesse caso.
 */
export function extractNif(v: unknown): string | null {
  const s = clean(v);
  if (!s) return null;
  // Procura uma sequência de exatamente 9 dígitos (não envolta noutros dígitos).
  const m = /(?<!\d)(\d{9})(?!\d)/.exec(s.replace(/\s/g, ""));
  return m ? m[1] : null;
}

function slugKey(s: string): string {
  return s
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w.\-]/g, "")
    .slice(0, 80);
}

// ── mapper principal ─────────────────────────────────────────────────────────────

export interface MapOptions {
  /** lat/lng já derivados da geometria pelo adaptador (fallback ao LatLong field). */
  lat?: number | null;
  lng?: number | null;
}

/**
 * Converte os attributes de uma feature ArcGIS numa TourismEstablishment.
 * Puro. Devolve null se não houver chave estável (sem registo nem objectid) — uma
 * linha sem id é inútil para upsert/cruzamento.
 *
 * Preferência de coordenadas: o campo LatLong (já em WGS84) tem prioridade; se
 * ausente/implausível, usa o lat/lng vindo da geometria (convertido pelo adaptador).
 */
export function mapTurismoFeature(
  attrs: Record<string, unknown>,
  cfg: TurismoDatasetConfig,
  opts: MapOptions = {},
): TourismEstablishment | null {
  const name = pick(attrs, cfg.nameFields);
  const registrationNum = pick(attrs, cfg.registrationFields);
  const municipality = pick(attrs, cfg.municipalityFields);
  const district = pick(attrs, cfg.districtFields);
  const status = pick(attrs, cfg.statusFields);
  const nif = (() => {
    for (const f of cfg.nifFields ?? []) {
      const n = extractNif(attrs[f]);
      if (n) return n;
    }
    return null;
  })();

  // Coordenadas: LatLong field (WGS84 nativo) tem prioridade.
  let lat: number | null = null;
  let lng: number | null = null;
  if (cfg.latLongField) {
    const parsed = parseLatLongField(attrs[cfg.latLongField]);
    if (isPlausiblePtCoord(parsed.lat, parsed.lng)) {
      lat = parsed.lat;
      lng = parsed.lng;
    }
  }
  if (lat == null && isPlausiblePtCoord(opts.lat ?? null, opts.lng ?? null)) {
    lat = opts.lat ?? null;
    lng = opts.lng ?? null;
  }

  // Chave estável: registo > objectid. Sem nenhum → não identificável.
  const oidField = cfg.objectIdField ?? "OBJECTID";
  const oid = clean(attrs[oidField]);
  const keyPart = registrationNum ?? oid;
  if (!keyPart) return null;
  const id = `${cfg.kind}:${slugKey(keyPart)}`;

  return {
    id,
    kind: cfg.kind,
    name,
    registrationNum,
    municipality,
    district,
    nif,
    lat,
    lng,
    status,
    raw: attrs,
  };
}
