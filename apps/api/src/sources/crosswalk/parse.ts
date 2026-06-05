/**
 * Mapeamento PURO (sem IO, sem rede) dos registos da GEO API PT
 * (`/municipios/freguesias`) → linhas do crosswalk muni↔geocod↔distrito.
 *
 * Cada registo de entrada tem a forma:
 *   { nome: string, dtmn: "1106", codigoine: "1106", freguesias: string[] }
 *
 * `dtmn`/`codigoine` é o DICOFRE de 4 dígitos do município (== region_code de
 * len 4 em indicator_values). Os 2 primeiros dígitos dão o distrito (tabela
 * estática autoritativa em ./distritos).
 *
 * 100% puro — testável isoladamente com um fixture de dados reais.
 */

import { distritoForGeocod } from "./distritos";

// ── Entrada (forma da GEO API PT) ────────────────────────────────────────────

export interface GeoapiMunicipioRecord {
  nome: string;
  /** DICOFRE 4 dígitos do município */
  dtmn?: string;
  /** Alias de dtmn em algumas respostas */
  codigoine?: string;
  freguesias?: string[];
  [k: string]: unknown;
}

// ── Saída (linha do crosswalk) ────────────────────────────────────────────────

export interface MuniCrosswalkRow {
  geocod: string;
  municipio: string;
  distrito: string;
  nuts3: string | null;
  nuts2: string | null;
  raw: Record<string, unknown>;
}

/** Normaliza acentuação irregular (a GEO API tem "Albergaria-a-velha" etc.). */
function titleCasePt(s: string): string {
  // Mantém o texto tal como vem (preservação fiel da fonte); apenas trim.
  return s.trim();
}

/** Extrai o geocod de 4 dígitos de um registo (dtmn tem prioridade). */
export function geocodOf(rec: GeoapiMunicipioRecord): string | null {
  const raw = rec.dtmn ?? rec.codigoine;
  if (raw == null) return null;
  const digits = String(raw).trim();
  // Aceita 4 dígitos (município). Normaliza com zero à esquerda se vier "101".
  const padded = digits.padStart(4, "0");
  return /^\d{4}$/.test(padded) ? padded : null;
}

/**
 * Mapeia um array de registos da GEO API → linhas do crosswalk.
 *
 * - Resolve distrito a partir do prefixo DICOFRE (tabela estática).
 * - nuts3 fica null (não disponível neste endpoint; enriquecido à parte).
 * - nuts2 vem do fallback estável do distrito (null quando ambíguo).
 * - Registos sem geocod válido ou sem distrito reconhecido são ignorados.
 * - Dedupe por geocod (o último vence) — o endpoint não deve ter duplicados.
 */
export function mapCrosswalk(records: GeoapiMunicipioRecord[]): MuniCrosswalkRow[] {
  const byGeocod = new Map<string, MuniCrosswalkRow>();

  for (const rec of records) {
    const geocod = geocodOf(rec);
    if (!geocod) continue;

    const dist = distritoForGeocod(geocod);
    if (!dist) continue; // prefixo desconhecido → não inventar distrito

    const municipio = titleCasePt(String(rec.nome ?? "")).trim();
    if (!municipio) continue;

    byGeocod.set(geocod, {
      geocod,
      municipio,
      distrito: dist.nome,
      nuts3: null,
      nuts2: dist.nuts2,
      raw: {
        nome: rec.nome,
        dtmn: rec.dtmn ?? null,
        codigoine: rec.codigoine ?? null,
        distrito_codigo: geocod.slice(0, 2),
        n_freguesias: Array.isArray(rec.freguesias) ? rec.freguesias.length : null,
      },
    });
  }

  // Ordena por geocod para saída determinística.
  return [...byGeocod.values()].sort((a, b) => a.geocod.localeCompare(b.geocod));
}
