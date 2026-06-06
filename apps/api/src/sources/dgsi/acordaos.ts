/**
 * Conector DGSI — acórdãos dos tribunais superiores (www.dgsi.pt).
 *
 * Recon real (2026-06-05): o DGSI corre IBM/Lotus Domino. Cada tribunal é uma
 * base ".nsf" (jstj=STJ, jtrl=TR Lisboa, jtrp=TR Porto, jtrc=TR Coimbra,
 * jtre=TR Évora, jtrg=TR Guimarães). A pesquisa full-text faz-se via
 *
 *   http://www.dgsi.pt/<base>.nsf/<viewId>?SearchView&Query=<q>&SearchMax=<n>
 *
 * em que <viewId> é o ID (replica) da vista por defeito da base. O URL antigo
 * (`/<base>.nsf/0?SearchView`) devolvia HTTP 404/500 porque a vista "0" não
 * existe — daí 0 acórdãos. A página de resultados é uma <table> com colunas:
 *
 *   [ícone relevância] | SESSÃO (MM/DD/YYYY) | PROCESSO (link) | RELATOR | DESCRITOR (sep. <br>)
 *
 * O sumário NÃO está na lista — está no documento individual (?OpenDocument),
 * servido em ISO-8859-1 com campos "Sumário :", "Data do Acórdão:", etc.
 *
 * Parser puro (sem I/O) + fixtures REAIS capturadas em tests/fixtures/.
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
  relator: string | null;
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

// ─── Parser da página de RESULTADOS de pesquisa (puro, sem I/O) ────────────────

/**
 * Extrai registos de acórdãos da página de resultados de pesquisa (`?SearchView`)
 * de uma base DGSI/Domino. Cada acórdão é um <tr> com 4-5 <td>:
 *   [ícone] | SESSÃO (data) | PROCESSO (link c/ número) | RELATOR | DESCRITOR (<br>).
 * Defensivo: linhas sem link de processo são ignoradas.
 */
export function parseAcordaos(html: string, court = "STJ"): JurisRecord[] {
  const records: JurisRecord[] = [];
  if (!html) return records;

  const seen = new Set<string>();

  // Cada acórdão está num <tr> que contém um link "...?OpenDocument".
  const trPattern = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;

  while ((trMatch = trPattern.exec(html)) !== null) {
    const row = trMatch[1];

    // Precisamos de um link para um documento (acórdão).
    const linkMatch = row.match(
      /<a\s[^>]*href="([^"]*\?OpenDocument[^"]*)"[^>]*>\s*([\s\S]*?)<\/a>/i,
    );
    if (!linkMatch) continue;

    const rawHref = linkMatch[1].replace(/&amp;/g, "&");
    const processNum = decode(stripTags(linkMatch[2])).trim();
    if (!processNum) continue;

    // Células <td> em ordem.
    const cells = extractCellsRaw(row);
    if (cells.length < 2) continue;

    const cellTexts = cells.map((c) => decode(stripTags(c)).trim());

    // Data: primeira célula que pareça uma data.
    const date = extractDate(cellTexts);

    // Descritores: a célula que contém o link do processo é a "PROCESSO";
    // a célula de descritores é a que tem <br> e NÃO contém o link.
    // Heurística: a última célula com texto (depois do RELATOR) costuma ser
    // a de descritores; usamos a que contém <br> ou, em alternativa, a mais
    // longa que não seja o nº de processo nem a data nem o relator.
    const descriptors = extractDescriptors(cells, cellTexts, processNum);

    // Relator: célula de texto curto, em maiúsculas, que não é processo/data/descritores.
    const relator = extractRelator(cellTexts, processNum, date, descriptors);

    const fullText = [processNum, descriptors.join(" "), relator ?? ""].join(" ");
    const crimeTags = classifyCrimes(fullText);

    const url = rawHref.startsWith("http")
      ? rawHref
      : `https://www.dgsi.pt${rawHref.startsWith("/") ? "" : "/"}${rawHref}`;

    // id estável: court + docId (UNID) do URL se existir, senão processNum.
    const docId = extractDocId(rawHref);
    const id = docId
      ? `${court}:${docId}`
      : `${court}:${processNum.replace(/\s+/g, "").toUpperCase()}`;

    if (seen.has(id)) continue;
    seen.add(id);

    records.push({
      id,
      court,
      processNum,
      date,
      descriptors,
      crimeTags,
      summary: null, // preenchido por enriquecimento (parseAcordaoDoc), opcional
      relator: relator ?? null,
      url,
      raw: { court, processNum, date, descriptors, relator, url, docId },
    });
  }

  return records;
}

// ─── Parser do DOCUMENTO individual (puro) ─────────────────────────────────────

export interface AcordaoDoc {
  summary: string | null;
  date: string | null;
  descriptors: string[];
  relator: string | null;
  decisao: string | null;
}

/**
 * Extrai o sumário e metadados de um acórdão individual (`?OpenDocument`).
 * O documento é uma "form" Domino: pares "Rótulo : valor" dentro de células.
 * Esta página é servida em ISO-8859-1 — o chamador deve decodificar os bytes
 * em latin1 ANTES de invocar este parser.
 */
export function parseAcordaoDoc(html: string): AcordaoDoc {
  const text = decode(stripTags(html)).replace(/\s+/g, " ").trim();

  const field = (label: RegExp): string | null => {
    const m = text.match(label);
    return m ? m[1].trim() : null;
  };

  // "Sumário : ... " até ao rótulo seguinte conhecido.
  const sumarioRaw = field(
    /Sum[áa]rio\s*:\s*([\s\S]*?)(?:Decis[ãa]o\s*:|Texto Integral|Tribunal\s+da\s+Relação|Tribunal\s+Recorrido|Data\s+da\s+Decis[ãa]o|Área\s+Tem[áa]tica|$)/i,
  );
  const summary = sumarioRaw && sumarioRaw.length > 0 ? sumarioRaw : null;

  const decisao = field(/Decis[ãa]o\s*:\s*([^.]*?\.)/i);

  // "Data do Acórdão: MM/DD/YYYY" — Domino renderiza em MM/DD/YYYY.
  const dataRaw = field(/Data do Ac[óo]rd[ãa]o\s*:\s*([\d/.\-]+)/i);
  const date = dataRaw ? normalizeDate(dataRaw) : null;

  const relator = field(/Relator\s*:\s*([A-ZÀ-Ú][^:]*?)(?:\s+Descritores|\s+Nº|$)/);

  const descRaw = field(/Descritores\s*:\s*([\s\S]*?)(?:N[ºo]\s+do\s+Documento|N[ºo]\s+Convencional|Data do Ac[óo]rd[ãa]o|$)/i);
  const descriptors = descRaw
    ? descRaw
        .split(/\s{2,}| /)
        .map((d) => d.trim())
        .filter((d) => d.length > 1)
    : [];

  return {
    summary: summary ? summary.replace(/\s+/g, " ").trim() : null,
    date,
    descriptors,
    relator: relator ? relator.replace(/\s+/g, " ").trim() : null,
    decisao: decisao ? decisao.replace(/\s+/g, " ").trim() : null,
  };
}

// ─── Helpers de parse ──────────────────────────────────────────────────────────

/** Devolve o HTML interno de cada <td> da linha (sem stripping). */
function extractCellsRaw(row: string): string[] {
  const cells: string[] = [];
  const tdPattern = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
  let m: RegExpExecArray | null;
  while ((m = tdPattern.exec(row)) !== null) cells.push(m[1]);
  return cells;
}

/** Descritores: a célula com <br> que NÃO contém o link do processo. */
function extractDescriptors(
  cellsRaw: string[],
  cellTexts: string[],
  processNum: string,
): string[] {
  // Candidatas: células que contêm <br> (lista de descritores).
  for (let i = cellsRaw.length - 1; i >= 0; i--) {
    if (/<br\b/i.test(cellsRaw[i]) && !/\?OpenDocument/i.test(cellsRaw[i])) {
      return splitDescriptors(cellsRaw[i]);
    }
  }
  // Sem <br>: a última célula não-vazia que não seja o nº de processo nem data.
  const last = cellTexts[cellTexts.length - 1] ?? "";
  if (last && last !== processNum && !/^\d{1,4}[/.\-]\d{1,2}/.test(last)) {
    return splitDescriptors(cellsRaw[cellsRaw.length - 1]);
  }
  return [];
}

/** Parte uma célula de descritores (separados por <br>) numa lista limpa. */
function splitDescriptors(cellRaw: string): string[] {
  return cellRaw
    .split(/<br\s*\/?>/i)
    .map((part) => decode(stripTags(part)).trim())
    .filter((d) => d.length > 1)
    // Também aceita ";" como separador (vista por defeito antiga).
    .flatMap((d) => (d.includes(";") ? d.split(";").map((x) => x.trim()) : [d]))
    .filter(Boolean);
}

/** Relator: célula de texto (nome em maiúsculas) distinta de processo/data/descritores. */
function extractRelator(
  cellTexts: string[],
  processNum: string,
  date: string | null,
  descriptors: string[],
): string | null {
  const descSet = new Set(descriptors.map((d) => d.toUpperCase()));
  for (const t of cellTexts) {
    if (!t || t === processNum) continue;
    if (/\d{1,4}[/.\-]\d{1,2}[/.\-]\d{2,4}/.test(t)) continue; // é data
    if (descSet.has(t.toUpperCase())) continue;
    // Um relator é tipicamente um nome em maiúsculas, sem ";"/"<br>".
    if (/[A-Za-zÀ-Úà-ú]/.test(t) && !t.includes(";") && t.length < 60) {
      // evita confundir com a célula de descritores (várias linhas)
      if (descriptors.length > 0 && descriptors.some((d) => t.includes(d))) continue;
      return t;
    }
  }
  return null;
}

/** Extrai a UNID (docId Domino, 32 hex) do href do documento. */
function extractDocId(href: string): string | null {
  const m = href.match(/\.nsf\/[0-9a-f]{32}\/([0-9a-f]{32})\?OpenDocument/i);
  return m ? m[1] : null;
}

/**
 * Normaliza uma data DGSI para ISO "YYYY-MM-DD".
 * A página de resultados (?SearchView) usa MM/DD/YYYY (ordem americana).
 * Defensivo: se o 1º componente > 12, é DD/MM/YYYY; YYYY-MM-DD passa direto.
 */
function normalizeDate(raw: string): string | null {
  const s = raw.trim();
  // YYYY-MM-DD (já ISO)
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  // A/B/YYYY (ou com '-' ou '.')
  m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/);
  if (m) {
    let a = Number(m[1]);
    let b = Number(m[2]);
    const y = m[3];
    let month: number;
    let day: number;
    if (a > 12 && b <= 12) {
      // claramente DD/MM
      day = a;
      month = b;
    } else {
      // ordem Domino padrão: MM/DD
      month = a;
      day = b;
    }
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  // DD-MM-YYYY já tratado acima; YYYY/MM/DD
  m = s.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (m) {
    return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  }
  return null;
}

function extractDate(cells: string[]): string | null {
  for (const c of cells) {
    const m = c.match(/\b(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{2,4})\b/);
    if (m) {
      const iso = normalizeDate(m[0]);
      if (iso) return iso;
    }
  }
  return null;
}

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ").trim();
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

// ─── Conector HTTP ─────────────────────────────────────────────────────────────

/**
 * Tribunais suportados: base ".nsf" + ID da vista por defeito (replica/viewId).
 * Recon 2026-06-05 (IDs extraídos dos links "?OpenDocument" da vista por defeito).
 * Se o DGSI rodar os IDs, basta voltar a capturá-los da página `/<base>.nsf`.
 */
export const COURTS: Record<string, { base: string; viewId: string }> = {
  STJ: { base: "jstj", viewId: "954f0ce6ad9dd8b980256b5f003fa814" },
  TRL: { base: "jtrl", viewId: "33182fc732316039802565fa00497eec" },
  TRP: { base: "jtrp", viewId: "56a6e7121657f91e80257cda00381fdf" },
  TRC: { base: "jtrc", viewId: "8fe0e606d8f56b22802576c0005637dc" },
  TRE: { base: "jtre", viewId: "134973db04f39bf2802579bf005f080b" },
  TRG: { base: "jtrg", viewId: "86c25a698e4e7cb7802579ec004d3832" },
};

const DGSI_BASE = "https://www.dgsi.pt";

/** Query full-text Domino para crimes de corrupção (operador OR). */
export const SEARCH_QUERY =
  'corrupção OR peculato OR prevaricação OR "tráfico de influência" OR ' +
  "branqueamento OR concussão OR \"participação económica em negócio\"";

/**
 * Constrói o URL de pesquisa full-text (`?SearchView`) para um tribunal.
 * Função pura (sem I/O); o fetch vive no conetor (`./connector`).
 */
export function searchUrl(court: string, query = SEARCH_QUERY, count = 50): string {
  const c = COURTS[court];
  if (!c) throw new Error(`tribunal desconhecido: ${court}`);
  const q = encodeURIComponent(query);
  return `${DGSI_BASE}/${c.base}.nsf/${c.viewId}?SearchView&Query=${q}&SearchMax=${count}`;
}
