/**
 * Parser puro para notices do TED (Tenders Electronic Daily / Suplemento JO UE).
 * Fonte: TED Search API v3 — POST https://api.ted.europa.eu/v3/notices/search
 *
 * Forma de cada notice (campos pedidos na projeção `fields`):
 *   publication-number : "386602-2026"                (string)
 *   publication-date   : "2026-06-05+02:00"           (data ISO + offset TZ)
 *   buyer-name         : { por:["..."], eng:["..."] } (multilingue, valores = array)
 *   buyer-country      : ["PRT"]                       (array de ISO3)
 *   notice-title       : { por:"...", eng:"..." }      (multilingue, valores = string)
 *   total-value        : 408470.93                     (number, EUR)
 *   winner-name        : { por:["..."] }               (multilingue, valores = array)
 *   classification-cpv : ["72500000","72500000"]       (array, pode ter duplicados)
 *   procedure-type     : "open"                         (string)
 *   notice-type        : "cn-standard" | "can-standard" (string)
 *   links              : { html:{POR,ENG,...}, xml:{MUL}, ... }
 *
 * 100% puro — sem rede, sem BD. Só importa parseNum (utilitário puro).
 */

import { parseNum } from "../../utils/parse-num";
import type { TedNotice } from "../../repo/ted";

// Ordem de preferência de idioma para campos multilingues (PT-PT primeiro).
const LANG_PREF = ["por", "eng", "fra", "spa", "deu", "ita"];

/**
 * Extrai a melhor string de um campo multilingue do TED.
 * Aceita { lang: "str" } ou { lang: ["str", ...] } (e variantes).
 * Devolve a 1.ª string não-vazia segundo LANG_PREF, depois qualquer idioma.
 */
export function pickLang(field: unknown): string | null {
  if (field == null) return null;
  // Campo simples (string) — alguns endpoints devolvem texto direto.
  if (typeof field === "string") {
    const s = field.trim();
    return s === "" ? null : s;
  }
  if (typeof field !== "object") return null;

  const obj = field as Record<string, unknown>;
  const flat = (v: unknown): string | null => {
    if (v == null) return null;
    if (Array.isArray(v)) {
      for (const item of v) {
        const s = flat(item);
        if (s) return s;
      }
      return null;
    }
    const s = String(v).trim();
    return s === "" ? null : s;
  };

  // 1.º por preferência de idioma
  for (const lang of LANG_PREF) {
    const s = flat(obj[lang]);
    if (s) return s;
  }
  // 2.º qualquer idioma disponível (ordem das chaves)
  for (const key of Object.keys(obj)) {
    const s = flat(obj[key]);
    if (s) return s;
  }
  return null;
}

/** Primeiro elemento (não-vazio) de um array, ou o próprio valor se escalar. */
function first(v: unknown): string | null {
  if (v == null) return null;
  if (Array.isArray(v)) {
    for (const item of v) {
      if (item == null) continue;
      const s = String(item).trim();
      if (s !== "") return s;
    }
    return null;
  }
  const s = String(v).trim();
  return s === "" ? null : s;
}

/**
 * Normaliza a data de publicação do TED para ISO "YYYY-MM-DD".
 * Input típico: "2026-06-05+02:00" (data + offset) ou "2026-06-05".
 */
export function tedDate(v: unknown): string | null {
  if (v == null) return null;
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/**
 * Escolhe o melhor URL HTML do notice (PT > EN > qualquer HTML > XML MUL).
 */
function pickUrl(links: unknown, noticeId: string | null): string | null {
  if (links && typeof links === "object") {
    const l = links as Record<string, any>;
    const html = l.html;
    if (html && typeof html === "object") {
      const pref = html.POR ?? html.ENG;
      if (typeof pref === "string" && pref) return pref;
      for (const k of Object.keys(html)) {
        if (typeof html[k] === "string" && html[k]) return html[k];
      }
    }
    const xml = l.xml;
    if (xml && typeof xml === "object") {
      const mul = xml.MUL;
      if (typeof mul === "string" && mul) return mul;
    }
  }
  // Fallback determinístico a partir do publication-number.
  return noticeId ? `https://ted.europa.eu/en/notice/-/detail/${noticeId}` : null;
}

/**
 * Converte um notice cru da API TED num TedNotice normalizado.
 * @param rec - objeto de um elemento de `notices[]` na resposta da API
 */
export function mapTedNotice(rec: Record<string, unknown>): TedNotice {
  const noticeId = first(rec["publication-number"]);
  const id = `ted:${noticeId ?? "unknown"}`;

  return {
    id,
    noticeId,
    title: pickLang(rec["notice-title"]),
    buyerName: pickLang(rec["buyer-name"]),
    buyerCountry: first(rec["buyer-country"]),
    supplierName: pickLang(rec["winner-name"]),
    valueEur: parseNum(rec["total-value"]),
    // O endpoint de pesquisa não devolve código de moeda na projeção; os valores
    // do TED são, por convenção, normalizados em EUR. Mantém-se 'EUR' como default.
    currency: rec["total-value"] != null ? "EUR" : null,
    cpv: first(rec["classification-cpv"]),
    procedureType: first(rec["procedure-type"]),
    publicationDate: tedDate(rec["publication-date"]),
    url: pickUrl(rec["links"], noticeId),
    raw: rec,
  };
}
