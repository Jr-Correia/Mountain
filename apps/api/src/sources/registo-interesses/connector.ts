/**
 * Conector "Registo de Interesses dos Deputados" (Assembleia da República).
 *
 * Fonte (público, sem login): parlamento.pt → Dados Abertos → "Registo Biográfico".
 *   Cada legislatura tem uma pasta navegável que expõe um ficheiro
 *   RegistoInteressesXX_json.txt (JSON), servido por:
 *     https://app.parlamento.pt/webutils/docs/doc.txt?path=<token>&fich=RegistoInteressesXX_json.txt&Inline=true
 *
 * O JSON é um array de Deputados, cada um com RegistoInteressesV1..V5. O modelo V5
 * (legislatura XV em diante) traz os line-items detalhados (cargos, participações
 * sociais, atividades, apoios, outras situações). Ver parse.ts e data-catalog.md.
 *
 * Fluxo (tolerante; um erro numa legislatura não interrompe as restantes):
 *   1. Descobre o URL do ficheiro JSON de cada legislatura a partir da página da
 *      pasta (o token `path=` é encriptado e pode rodar) — com fallback para os
 *      URLs conhecidos capturados no recon (2026-06-05).
 *   2. Para cada legislatura: fetch (AbortSignal.timeout) + delay educado.
 *   3. Valida que a resposta é JSON (não HTML de erro) → archiveRaw (snapshot).
 *   4. parseRegistoInteresses() — parser puro sobre o JSON.
 *   5. upsertMpInterests().
 *
 * NOTA: a AR serve doc.txt com Content-Type genérico; validamos pelo conteúdo
 * (começa por '[' ou '{'). Links partidos/SharePoint devolvem HTML — ignorados.
 */

import { archiveRaw } from "../../repo/source-files";
import { parseRegistoInteresses } from "./parse";
import { upsertMpInterests, type MpInterest } from "../../repo/mp-interests";

const SOURCE = "parlamento.pt/RegistoInteresses";
const BASE = "https://www.parlamento.pt";
const TIMEOUT_MS = 30_000;
const DELAY_MS = 1500;

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "application/json,text/plain,*/*",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

interface LegislaturaTarget {
  legislatura: string;       // 'XV' | 'XVI' | 'XVII'
  folderUrl: string;         // página da pasta na Dados Abertos (descoberta dinâmica)
  fallbackJsonUrl: string;   // URL do JSON conhecido (recon 2026-06-05)
}

// Páginas de pasta + URLs de JSON conhecidos (capturados ao vivo em 2026-06-05).
// A descoberta dinâmica tenta primeiro a folderUrl; se falhar, usa o fallback.
const TARGETS: LegislaturaTarget[] = [
  {
    legislatura: "XVII",
    folderUrl:
      `${BASE}/Cidadania/Paginas/DARegistoBiografico.aspx?t=57465a4a5353424d5a576470633278686448567959513d3d`,
    fallbackJsonUrl:
      "https://app.parlamento.pt/webutils/docs/doc.txt?path=PHls5wtjxkRXY47RiJyjb2im4k%2fDMQNtUMwrte4MWVLoWBlsDljA4ykVPSsTFl%2f%2f2cPbTqo5zZmUTJjGC2e33ihLc8dw4ZEkKofkynSPxJ1KXajNVedH1s0mnt1JgQboag9cd2rxEZVleip2AOxk0NSTRHobOX94qZ%2bUr7WZ0NcNg%2fDNMjB1qF1l1nRJ78nC7wmzr98L8wurlc96SfsjJKOGz0FPhIdK%2fIdHTbhpYA5OIAdMWdRPwcAM9g74p3S6eJa8yXYL4FdDoAGBjHSrnLefdC1qazmYndMAFGmGZ8tyeIdO36qHW0UALUScJ8cMopGPgp2cwBlJJ%2bFWZuPf6BjlmleVlIZicTVO8z7Z6dSGoxDivA%2bG6q6WtD%2bgeqf3dUVXEnbDOYUR0mLMuC04a0AtZS4tYk3hfLxuxhmk%2bmo%3d&fich=RegistoInteressesXVII_json.txt&Inline=true",
  },
  {
    legislatura: "XVI",
    folderUrl:
      `${BASE}/Cidadania/Paginas/DARegistoBiografico.aspx?t=57465a4a4945786c5a326c7a6247463064584a68`,
    fallbackJsonUrl:
      "https://app.parlamento.pt/webutils/docs/doc.txt?path=4udeNHhMkVkcBZPhDRnMVkYzEuZ8o2QfKrzPHoxbhqWHR0hkjWp9eimZR7%2b3Dqz3TMsq4Lfn6pAEDXBI9sCO6BcQelNuwjBOk9RkxYZz%2faCag5VR%2fmuapeQUCMzanhiUtJ6hDEmnR4uCDCexVf1072iFNYP7TuC6Sc5GOjFyCuGgVx1plAkaT9STmh4yK5xCOXgCjeiQOA2ch%2ft0LHQiPIZmgvo5Uv9ybM4trIvKmEd7X1VjamiFT5Q1XE6%2fO0rC42kv47cbDlbyvwQXT5AVW5Y14jXhOLAedYoocOYMltqjmkF2trZdTT63JMUZaMre85Tt%2fF2WGkaYQBiapsQ8fijCag%2b9AayIa7aPEJ6VJt9i6SSqNKjFrONcJhbxOH3mRHfPlqK5yEQtWPQgrYNrLw%3d%3d&fich=RegistoInteressesXVI_json.txt&Inline=true",
  },
  {
    legislatura: "XV",
    folderUrl:
      `${BASE}/Cidadania/Paginas/DARegistoBiografico.aspx?t=574659675447566e61584e7359585231636d453d`,
    fallbackJsonUrl:
      "https://app.parlamento.pt/webutils/docs/doc.txt?path=6GzLSs7Gw5K9cn8cg%2fdtG19UczW%2bWRArPs5h9GxeTYH6i2oKZAZsgnCNnyRGS00JBss6jXUteQfnfVmh%2fEyaUuoRID8RaJ3R%2fNueD0FRJryEVgfW8AfEcCruMQNItt8RiQlzJQ0hMNyZZWWMs8sRMOlrANR5iS%2fojoRiSMVacxyUT7GY4BDboHpWNY1qVOljH%2fZRESWFGDYetbDTlBomZLFIWizQOHChSM1hJronslMiadOiPuOqYlKgfde4tbtbLtzti6AbGnIH7vnLPSAo8ZFQu%2fCvyqHUcxdb9KsgO7oYKEDVpm6kdV1C%2bsrT9WUva3JTjtaPuQ2bXxcfKRshtbS6PBeIg9u%2b9MLn1Pu%2bzkBBDZ8cWCa3e%2b7enxkPuYAvOxS9CYYQ%2fZWtXh0nprx7TQ%3d%3d&fich=RegistoInteressesXV_json.txt&Inline=true",
  },
];

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Descobre o URL do ficheiro RegistoInteressesXX_json.txt a partir da página da
 * pasta. Tolerante: devolve null se o GET falhar ou o href não existir.
 * Função IO; o parser permanece puro.
 */
export async function discoverJsonUrl(
  folderUrl: string,
  legislatura: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  let html = "";
  try {
    const res = await fetchImpl(folderUrl, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    html = await res.text();
  } catch {
    return null;
  }
  // procura href para .../doc.txt?...fich=RegistoInteresses<LEG>_json.txt...
  const leg = legislatura.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(
    `href=["'](https://app\\.parlamento\\.pt/webutils/docs/doc\\.txt\\?[^"']*fich=RegistoInteresses${leg}_json\\.txt[^"']*)["']`,
    "i",
  );
  const m = html.match(re);
  if (m && m[1]) return m[1].replace(/&amp;/g, "&");
  return null;
}

export interface IngestRegistoInteressesResult {
  rows: number;
  legislaturasProcessed: number;   // legislaturas cujo JSON foi descarregado
  legislaturasParsed: number;      // legislaturas com line-items extraídos
  byLegislatura: Record<string, number>;
}

export interface IngestRegistoInteressesOptions {
  /** Limita as legislaturas a ingerir (ex.: ['XV']). Default: todas conhecidas. */
  legislaturas?: string[];
  /** Permite injetar um fetcher nos testes (default: global fetch). */
  fetchImpl?: typeof fetch;
}

/**
 * Ingestão principal do Registo de Interesses.
 * Best-effort: falhas de rede/formato numa legislatura não interrompem as outras.
 */
export async function ingestRegistoInteresses(
  opts: IngestRegistoInteressesOptions = {},
): Promise<IngestRegistoInteressesResult> {
  const doFetch = opts.fetchImpl ?? fetch;
  const targets = opts.legislaturas
    ? TARGETS.filter((t) => opts.legislaturas!.includes(t.legislatura))
    : TARGETS;

  let rows = 0;
  let legislaturasProcessed = 0;
  let legislaturasParsed = 0;
  const byLegislatura: Record<string, number> = {};
  const toUpsert: MpInterest[] = [];

  for (const t of targets) {
    try {
      await sleep(DELAY_MS);

      // 1) descoberta dinâmica do URL (fallback para o conhecido)
      let jsonUrl = await discoverJsonUrl(t.folderUrl, t.legislatura, doFetch);
      if (!jsonUrl) {
        console.warn(
          `[registo-interesses] ${t.legislatura}: descoberta falhou — uso do URL conhecido`,
        );
        jsonUrl = t.fallbackJsonUrl;
      }

      // 2) fetch do JSON
      const res = await doFetch(jsonUrl, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        console.warn(`[registo-interesses] ${t.legislatura}: HTTP ${res.status} — ${jsonUrl.slice(0, 80)}`);
        continue;
      }
      const text = await res.text();

      // 3) valida que é JSON (não HTML de erro do SharePoint)
      const trimmed = text.trimStart();
      if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) {
        console.warn(
          `[registo-interesses] ${t.legislatura}: resposta não-JSON (link partido?) — ignorada`,
        );
        continue;
      }
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        console.warn(`[registo-interesses] ${t.legislatura}: JSON inválido — ignorado`);
        continue;
      }
      legislaturasProcessed++;

      // 4) snapshot dos bytes originais (independência de terceiros)
      await archiveRaw(
        {
          source: SOURCE,
          kind: "json",
          fileName: `RegistoInteresses${t.legislatura}_json.json`,
          url: jsonUrl,
          meta: { legislatura: t.legislatura },
        },
        Buffer.from(text, "utf-8"),
      );

      // 5) parse puro
      const parsed = parseRegistoInteresses(json, {
        legislatura: t.legislatura,
        sourceUrl: jsonUrl,
      });
      byLegislatura[t.legislatura] = parsed.length;
      if (parsed.length > 0) legislaturasParsed++;
      console.log(`[registo-interesses] ${t.legislatura}: ${parsed.length} interesses extraídos`);
      for (const p of parsed) {
        toUpsert.push({
          id: p.id,
          deputyName: p.deputyName,
          legislatura: p.legislatura,
          category: p.category,
          description: p.description,
          entityName: p.entityName,
          entityNif: p.entityNif,
          role: p.role,
          period: p.period,
          url: p.url,
          raw: p.raw,
        });
      }
    } catch (err) {
      console.warn(
        `[registo-interesses] ${t.legislatura} erro:`,
        (err as any)?.message ?? err,
      );
    }
  }

  if (toUpsert.length > 0) {
    rows = await upsertMpInterests(toUpsert);
  }

  return { rows, legislaturasProcessed, legislaturasParsed, byLegislatura };
}
