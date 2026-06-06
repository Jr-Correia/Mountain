/**
 * Parser puro para entidades OpenSanctions no formato FollowTheMoney (FtM).
 * Fonte: https://data.opensanctions.org/  (coleções "sanctions" e "peps").
 *
 * Cada linha do ficheiro entities.ftm.json é UM objeto FtM:
 *   {
 *     "id": "NK-...",                     // id estável OpenSanctions
 *     "caption": "Nome de exibição",
 *     "schema": "Person"|"Company"|"Organization"|"LegalEntity"|...,
 *     "datasets": ["us_ofac_sdn","eu_fsf"],
 *     "target": true,
 *     "properties": {
 *       "name": [...], "alias": [...],
 *       "country": ["ru"], "nationality": ["ss"],
 *       "topics": ["sanction","role.pep","crime",...],
 *       "birthDate": ["1969-09-26"],
 *       "sourceUrl": ["https://..."], ...
 *     }
 *   }
 *
 * 100% puro — sem rede, sem BD, sem imports de cliente/db. Só importa o tipo
 * SanctionsPep (type-only) do repo, o que não puxa runtime.
 */

import type { SanctionsPep } from "../../repo/sanctions-pep";

/** Entidade FtM crua (forma mínima usada pelo parser). */
export interface OsEntity {
  id?: unknown;
  caption?: unknown;
  schema?: unknown;
  datasets?: unknown;
  target?: unknown;
  properties?: Record<string, unknown>;
  [k: string]: unknown;
}

/** Converte qualquer valor num array de strings limpas (trim, sem vazios). */
function toStrArray(v: unknown): string[] {
  if (v == null) return [];
  const arr = Array.isArray(v) ? v : [v];
  const out: string[] = [];
  for (const item of arr) {
    if (item == null) continue;
    const s = String(item).trim();
    if (s !== "") out.push(s);
  }
  return out;
}

/** 1.ª string não-vazia de um valor (array ou escalar), ou null. */
function first(v: unknown): string | null {
  const a = toStrArray(v);
  return a.length > 0 ? a[0] : null;
}

/** Dedupe preservando ordem; ignora vazios. */
function uniq(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (!seen.has(v)) { seen.add(v); out.push(v); }
  }
  return out;
}

/** Codigos de país FtM são ISO2 minúsculas — normaliza (lowercase, trim). */
function normCountry(v: string): string {
  return v.trim().toLowerCase();
}

/**
 * Constrói o URL canónico da entidade.
 * Preferência: properties.sourceUrl[0]; senão a ficha pública OpenSanctions.
 */
function buildUrl(props: Record<string, unknown>, id: string | null): string | null {
  const src = first(props["sourceUrl"]);
  if (src) return src;
  if (id) return `https://www.opensanctions.org/entities/${id}/`;
  return null;
}

/**
 * Mapeia uma entidade FtM crua do OpenSanctions para a linha SanctionsPep.
 * Lança se a entidade não tiver `id` (sem PK não há registo possível).
 *
 * - name      = caption || properties.name[0]
 * - aliases   = properties.alias + nomes alternativos (name[1..]) — sem o principal
 * - countries = uniq(country + nationality), ISO2 minúsculas
 * - topics    = properties.topics (sanction | role.pep | crime | debarment | ...)
 * - datasets  = e.datasets (fontes)
 * - birthDate = properties.birthDate[0] (texto, pode ser "1969" ou "1969-09-26")
 */
export function mapOsEntity(entity: OsEntity): SanctionsPep {
  const id = first(entity.id);
  if (!id) {
    throw new Error("OpenSanctions: entidade sem id — não mapeável");
  }

  const props: Record<string, unknown> =
    entity.properties && typeof entity.properties === "object"
      ? (entity.properties as Record<string, unknown>)
      : {};

  const schema = first(entity.schema);
  const nameValues = toStrArray(props["name"]);
  const name = first(entity.caption) ?? nameValues[0] ?? null;

  // aliases: properties.alias + quaisquer outros nomes, exceto o principal.
  const aliasRaw = [...toStrArray(props["alias"]), ...nameValues];
  const aliases = uniq(aliasRaw.filter((a) => a !== name));

  // countries: country + nationality, normalizados ISO2 minúsculas, sem duplicados.
  const countries = uniq(
    [...toStrArray(props["country"]), ...toStrArray(props["nationality"])].map(normCountry),
  );

  const topics = uniq(toStrArray(props["topics"]));
  const datasets = uniq(toStrArray(entity.datasets));
  const birthDate = first(props["birthDate"]);

  return {
    id,
    schema,
    name,
    aliases,
    countries,
    topics,
    datasets,
    birthDate,
    url: buildUrl(props, id),
    raw: entity as Record<string, unknown>,
  };
}

/**
 * Decide se uma entidade deve ser ingerida.
 * Mantemos só entidades RELEVANTES para rastreio:
 *  - schema pessoa/empresa/organização (não Address/Vessel/Ownership/...),
 *  - com algum tópico relevante (sanction / pep / crime / debarment / ...),
 *  - alvos (target !== false). Entidades auxiliares (addresses, links) são ignoradas.
 * Tolerante: na dúvida (sem properties), devolve false.
 */
const RELEVANT_SCHEMAS = new Set([
  "Person",
  "Company",
  "Organization",
  "LegalEntity",
  "PublicBody",
]);

const RELEVANT_TOPIC_PREFIXES = ["sanction", "role.pep", "crime", "debarment", "poi", "wanted", "export.control"];

export function isRelevantOsEntity(entity: OsEntity): boolean {
  const schema = first(entity.schema);
  if (!schema || !RELEVANT_SCHEMAS.has(schema)) return false;
  // entidades auxiliares têm target=false; alvos têm target=true (ou ausente).
  if (entity.target === false) return false;
  const props =
    entity.properties && typeof entity.properties === "object"
      ? (entity.properties as Record<string, unknown>)
      : {};
  const topics = toStrArray(props["topics"]);
  if (topics.length === 0) return false;
  return topics.some((t) =>
    RELEVANT_TOPIC_PREFIXES.some((p) => t === p || t.startsWith(`${p}.`) || t.startsWith(p)),
  );
}
