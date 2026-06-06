/**
 * Parser puro para registos LEI do GLEIF (Global Legal Entity Identifier Foundation).
 * Fonte: GLEIF API v1 — GET https://api.gleif.org/api/v1/lei-records (JSON:API)
 *
 * Forma de cada elemento de `data[]` (JSON:API resource):
 *   {
 *     "type": "lei-records",
 *     "id": "98450093B09B7B82BD30",
 *     "attributes": {
 *       "lei": "98450093B09B7B82BD30",
 *       "entity": {
 *         "legalName": { "name": "Wisdom Embrace - Lda", "language": "pt" },
 *         "legalAddress": { "country": "PT", ... },
 *         "legalForm": { "id": "USOG", "other": null },     // código ELF (ISO 20275)
 *         "registeredAt": { "id": "RA000487", "other": null }, // Registration Authority GLEIF
 *         "registeredAs": "515985155",                         // ID no registo de origem (PT: NIPC/NIF)
 *         "status": "ACTIVE"
 *       },
 *       "registration": { "status": "ISSUED", ... }
 *     }
 *   }
 *
 * 100% puro — sem rede, sem BD. Só importa o TIPO LeiEntity (erased em runtime).
 */

import type { LeiEntity } from "../../repo/lei-entities";

/** Devolve string não-vazia trimada, ou null. */
function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

/**
 * Lê uma chave aninhada de um objeto sem lançar.
 * `get(obj, "entity", "legalName", "name")`.
 */
function get(obj: unknown, ...path: string[]): unknown {
  let cur: any = obj;
  for (const key of path) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = cur[key];
  }
  return cur;
}

/**
 * Converte um registo lei-records cru da API GLEIF num LeiEntity normalizado.
 * Tolerante: campos em falta → null; o `lei` é obrigatório (lança se ausente).
 *
 * @param rec - um elemento de `data[]` na resposta JSON:API
 */
export function mapLeiRecord(rec: Record<string, unknown>): LeiEntity {
  const attrs = (rec?.attributes ?? {}) as Record<string, unknown>;
  // lei: prefere attributes.lei, cai para o id JSON:API do recurso.
  const lei = str(attrs.lei) ?? str((rec as any)?.id);
  if (!lei) {
    throw new Error("LEI record sem 'lei'/'id' — registo inválido");
  }

  const entity = (attrs.entity ?? {}) as Record<string, unknown>;

  return {
    id: lei,
    lei,
    legalName: str(get(entity, "legalName", "name")),
    country: str(get(entity, "legalAddress", "country")),
    legalForm: str(get(entity, "legalForm", "id")),
    status: str(entity.status),
    registrationAuthority: str(get(entity, "registeredAt", "id")),
    // registeredAs é o ID no registo de origem; em PT = NIPC/NIF. Pode vir
    // como string ou (raramente) número — normalizamos para string.
    registrationId: str(entity.registeredAs),
    raw: rec,
  };
}
