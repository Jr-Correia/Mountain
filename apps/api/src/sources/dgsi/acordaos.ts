/**
 * Conector DGSI — acórdãos dos tribunais superiores (www.dgsi.pt).
 * O DGSI serve HTML estático; o parser é puro e testável com fixtures.
 *
 * Estado fetch real: [scraping/verificar]
 * URL tentada: https://www.dgsi.pt/jstj.nsf/0/...?OpenView&Start=1&Count=50
 * O site usa Domino/Lotus Notes, o HTML é frágil — parse defensivo.
 */

// ─── Tipo público ──────────────────────────────────────────────────────────────

export interface JurisRecord {
  id: string;
  court: string;
  processNum: string;
  date: string | null;       // "YYYY-MM-DD" ou null
  descriptors: string[];
  crimeTags: string[];
  summary: string | null;
  url: string | null;
  raw: Record<string, unknown>;
}

// ─── Classificador de crimes (função pura) ─────────────────────────────────────

const CRIME_RULES: Array<[RegExp, string]> = [
  [/corrup/i,                     "corrupção"],
  [/peculato/i,                   "peculato"],
  [/prevaric/i,                   "prevaricação"],
  [/tráfico de influên/i,         "tráfico de influência"],
  [/traf.*influ/i,                "tráfico de influência"],
  [/branqueamento/i,              "branqueamento"],
  [/participa.*económ.*negócio/i, "participação económica em negócio"],
  [/abuso de poder/i,             "abuso de poder"],
  [/fraude/i,                     "fraude"],
];

export function classifyCrimes(text: string): string[] {
  const found = new Set<string>();
  for (const [re, tag] of CRIME_RULES) {
    if (re.test(text)) found.add(tag);
  }
  return [...found];
}

// ─── Parser HTML (puro, sem I/O) ───────────────────────────────────────────────

/**
 * Extrai registos de acórdãos da página de resultados do DGSI.
 * O HTML de resultados do DGSI lista cada acórdão numa linha de tabela
 * com colunas: Processo | Data | Descritores | Sumário | Relator.
 * Sê defensivo — se o campo não existir, usa null/"".
 */
export function parseAcordaos(html: string, court = "STJ"): JurisRecord[] {
  const records: JurisRecord[] = [];

  // Cada acórdão está num <tr> que contém um link para o processo.
  // Padrão: <tr ...>...<a href="...">NÚMERO/ANO...</a>...</tr>
  // Usamos regex sobre o HTML raw (sem DOM — Bun não tem DOM nativo).

  // Extrair todos os blocos <tr>...</tr> (não-greedy, insensível a maiúsculas)
  const trPattern = /<tr[\s>]([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;

  while ((trMatch = trPattern.exec(html)) !== null) {
    const row = trMatch[1];

    // Precisamos de pelo menos um link com nº de processo
    const linkMatch = row.match(/<a\s[^>]*href="([^"]+)"[^>]*>\s*([^<]{3,60})\s*<\/a>/i);
    if (!linkMatch) continue;

    const rawHref = linkMatch[1];
    const rawLabel = decode(linkMatch[2]).trim();

    // O label deve parecer um nº de processo (contém / ou -)
    if (!/[\d\/\-]/.test(rawLabel)) continue;

    // Extrair células <td>
    const cells = extractCells(row);
    if (cells.length < 2) continue;

    const processNum = rawLabel;

    // Data: primeira célula que bate YYYY-MM-DD ou DD-MM-YYYY ou DD/MM/YYYY
    const dateStr = extractDate(cells);

    // Descritores: célula com vários termos separados por ";"
    const descriptorCell = cells.find((c) => c.includes(";") && c.length > 10) ?? "";
    const descriptors = descriptorCell
      ? descriptorCell.split(";").map((d) => d.trim()).filter(Boolean)
      : [];

    // Sumário: célula mais longa que não seja a de descritores
    const summary = cells
      .filter((c) => c !== descriptorCell && c.length > 30)
      .sort((a, b) => b.length - a.length)[0] ?? null;

    const fullText = [processNum, descriptors.join(" "), summary ?? ""].join(" ");
    const crimeTags = classifyCrimes(fullText);

    // URL absoluta
    const url = rawHref.startsWith("http")
      ? rawHref
      : `https://www.dgsi.pt${rawHref.startsWith("/") ? "" : "/"}${rawHref}`;

    // id estável: court + processNum normalizado
    const id = `${court}:${processNum.replace(/\s+/g, "").toUpperCase()}`;

    records.push({
      id,
      court,
      processNum,
      date: dateStr,
      descriptors,
      crimeTags,
      summary: summary ?? null,
      url,
      raw: { court, processNum, date: dateStr, descriptors, summary, url },
    });
  }

  return records;
}

// ─── Helpers de parse ──────────────────────────────────────────────────────────

function extractCells(row: string): string[] {
  const cells: string[] = [];
  const tdPattern = /<td[\s>]([\s\S]*?)<\/td>/gi;
  let m: RegExpExecArray | null;
  while ((m = tdPattern.exec(row)) !== null) {
    cells.push(stripTags(m[1]).trim());
  }
  return cells;
}

function extractDate(cells: string[]): string | null {
  for (const c of cells) {
    // DD-MM-YYYY ou DD/MM/YYYY
    const m1 = c.match(/\b(\d{2})[-\/](\d{2})[-\/](\d{4})\b/);
    if (m1) return `${m1[3]}-${m1[2]}-${m1[1]}`;
    // YYYY-MM-DD
    const m2 = c.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
    if (m2) return `${m2[1]}-${m2[2]}-${m2[3]}`;
  }
  return null;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function decode(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&nbsp;/g, " ");
}

// ─── Conector HTTP (best-effort) ───────────────────────────────────────────────

/**
 * Tribunais suportados com os respetivos caminhos DGSI (Lotus Notes /nsf/).
 * [scraping/verificar] — estrutura de URLs sujeita a alteração.
 */
const COURT_URLS: Record<string, string> = {
  STJ: "https://www.dgsi.pt/jstj.nsf",
  TRL: "https://www.dgsi.pt/jtrl.nsf",
  TRP: "https://www.dgsi.pt/jtrp.nsf",
  TRC: "https://www.dgsi.pt/jtrc.nsf",
  TRE: "https://www.dgsi.pt/jtre.nsf",
  TRG: "https://www.dgsi.pt/jtrg.nsf",
};

/** Descritores de pesquisa para crimes de corrupção */
const SEARCH_QUERY =
  "corrupção+peculato+prevaricação+tráfico+influência+branqueamento";

/**
 * Tenta descarregar acórdãos do DGSI para um tribunal.
 * Em caso de falha de rede/parse, devolve [].
 */
export async function fetchAcordaos(court = "STJ", count = 50): Promise<JurisRecord[]> {
  const base = COURT_URLS[court];
  if (!base) {
    console.warn(`[dgsi] tribunal desconhecido: ${court}`);
    return [];
  }

  // URL de pesquisa full-text do Domino/Lotus Notes
  // [scraping/verificar] — parâmetros exactos dependem da versão do servidor
  const url =
    `${base}/0?SearchView&Query=${SEARCH_QUERY}&SearchMax=${count}` +
    `&SearchWV=TRUE&SearchOrder=4`;

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "MountainBot/1.0 (plataforma civica anti-corrupcao; contacto: mountain@civic.pt)",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      console.warn(`[dgsi] HTTP ${res.status} para ${court} — a ignorar`);
      return [];
    }

    const html = await res.text();
    const records = parseAcordaos(html, court);
    console.log(`[dgsi] ${court}: ${records.length} acórdãos extraídos`);
    return records;
  } catch (err) {
    console.warn(`[dgsi] falha ao obter ${court}:`, (err as Error).message);
    return [];
  }
}

/**
 * Agrega acórdãos de todos os tribunais configurados.
 * Nunca rejeita — falhas individuais são silenciadas.
 */
export async function fetchAllAcordaos(): Promise<JurisRecord[]> {
  const courts = Object.keys(COURT_URLS);
  const results = await Promise.allSettled(courts.map((c) => fetchAcordaos(c)));
  const all: JurisRecord[] = [];
  for (const r of results) {
    if (r.status === "fulfilled") all.push(...r.value);
  }
  return all;
}
