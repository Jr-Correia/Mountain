/**
 * Conector para o Tribunal de Contas (tcontas.pt).
 * O site serve HTML SharePoint; o parser extrai relatórios/auditorias da listagem
 * organizada por ano (estrutura com divs "tc-item" / "tc-items").
 *
 * URLs:
 *   Anos.aspx  — lista os anos disponíveis com links para detalhe.aspx?dset=YYYY
 *   detalhe.aspx?dset=YYYY — lista relatórios do ano com divs "tc-item"
 *
 * Estado: [scraping/funcional] — seletores afinados contra HTML real de 2025-06-04.
 * Estratégia de fallback:
 *   1. tc-item divs (estrutura atual, 2025)
 *   2. tabela ms-listviewtable (estrutura anterior, mantida para fixtures/retrocompat)
 *   3. blocos div/article genéricos com class "relatorio"/"report"/"item"
 */

export interface AuditRecord {
  id: string;           // reportNum limpo ou hash título+data
  title: string;
  reportNum: string | null;
  date: string | null;  // ISO YYYY-MM-DD
  entity: string | null;
  category: string | null;
  summary: string | null;
  url: string | null;
  raw: Record<string, unknown>;
}

// ── URLs base ─────────────────────────────────────────────────────────────────
const BASE_URL = "https://www.tcontas.pt";

// Página de listagem por anos (relatórios de auditoria — principal categoria).
export const ANOS_URL = `${BASE_URL}/pt-pt/ProdutosTC/Relatorios/RelatoriosAuditoria/Pages/Anos.aspx`;

// Página de detalhe por ano — substituir YYYY pelo ano.
const YEAR_URL = (year: number | string) =>
  `${BASE_URL}/pt-pt/ProdutosTC/Relatorios/RelatoriosAuditoria/Pages/detalhe.aspx?dset=${year}`;

// Mantida para compatibilidade com testes de fixture legacy.
export const LIST_URL = ANOS_URL;

// ── Parser puro (sem I/O) ─────────────────────────────────────────────────────

/**
 * Extrai registos de auditoria a partir de HTML de uma página de listagem do TC.
 * Tenta três estratégias em cascata — defensivo, nunca lança exceção.
 *
 * Estratégia 1: tc-item divs (estrutura atual).
 * Estratégia 2: tabela ms-listviewtable (estrutura anterior / fixtures).
 * Estratégia 3: blocos div/article com class "relatorio"/"report"/"item".
 */
export function parseReports(html: string): AuditRecord[] {
  if (!html) return [];

  // Estratégia 1: tc-item divs (estrutura atual do tcontas.pt, 2025).
  const tcItems = parseTcItems(html);
  if (tcItems.length > 0) return tcItems;

  // Estratégia 2: tabela de listagem (<table …>) com linhas de relatórios.
  const tableRows = parseTableRows(html);
  if (tableRows.length > 0) return tableRows;

  // Estratégia 3: blocos de artigo/div com classe de relatório.
  return parseBlockDivs(html);
}

// ── Estratégia 1: tc-item divs ────────────────────────────────────────────────

function parseTcItems(html: string): AuditRecord[] {
  const records: AuditRecord[] = [];
  // Cada tc-item contém um <article> com header/h4/a, <p>, e footer com tc-date/tc-info.
  // Usamos a delimitação "</article>" + "</div>" como fim do bloco.
  const itemRe = /<div[^>]*class="tc-item"[^>]*>([\s\S]*?)<\/article>\s*<\/div>/g;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(html)) !== null) {
    const block = m[1];
    const rec = buildRecordFromTcItem(block);
    if (rec) records.push(rec);
  }
  return records;
}

function buildRecordFromTcItem(block: string): AuditRecord | null {
  // Link e conteúdo do h4 — usa aspas simples (href='...') ou duplas
  const hrefM = block.match(/href='([^']+)'/) ?? block.match(/href="([^"]+)"/);
  const url = hrefM ? resolveUrl(hrefM[1]) : null;

  // h4: "1ª Secção\nRelatório nº 01/2025-FC\nde 2025-05-20" (com <br>)
  const h4M = block.match(/<h4[^>]*>([\s\S]*?)<\/h4>/i);
  const h4Text = h4M ? stripTags(h4M[1]).replace(/\s+/g, " ").trim() : "";

  // Extrai número do relatório do h4 (padrão "nº DD/YYYY-XX" ou "n.º DD/YYYY")
  const reportNum = extractReportNum(h4Text);

  // <p> = descrição/título principal
  const pM = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
  const desc = pM ? stripTags(pM[1]).replace(/\s+/g, " ").trim() : "";

  // título = <p> se tiver conteúdo; fallback = h4 sem a parte de secção/data
  const title = desc || h4Text;
  if (!title || title.length < 5) return null;

  // Data em tc-date: "YYYY.MM.DD" (data de publicação no site)
  const tcDateM = block.match(/class="tc-date"[^>]*>[\s\S]*?<span>([\s\S]*?)<\/span>/);
  let date: string | null = null;
  if (tcDateM) {
    const raw = tcDateM[1].trim().replace(/\./g, "-");
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) date = raw;
  }
  // Fallback: extrair data do h4 ("de YYYY-MM-DD")
  if (!date) {
    const h4DateM = h4Text.match(/de\s+(20\d{2}-\d{2}-\d{2})/);
    if (h4DateM) date = h4DateM[1];
  }
  if (!date) date = extractDate(h4Text + " " + desc);

  // Categoria do tc-info
  const tcInfoM = block.match(/class="tc-info"[^>]*>([\s\S]*?)<\/span>/);
  const rawInfo = tcInfoM ? tcInfoM[1].trim() : "";
  const category = rawInfo || inferCategory(title, []);

  // Entidade auditada — extraída do título (parte após "–" ou "ao"/"à" + organismo)
  const entity = extractEntityFromTitle(title);

  const id = makeId(reportNum, title, date);
  return {
    id, title,
    reportNum: reportNum ?? null,
    date: date ?? null,
    entity: entity ?? null,
    category: category || null,
    summary: null,
    url,
    raw: { h4: h4Text, info: rawInfo },
  };
}

// ── Estratégia 2: tabela (legacy / fixtures) ──────────────────────────────────

function parseTableRows(html: string): AuditRecord[] {
  const records: AuditRecord[] = [];
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(html)) !== null) {
    const rowHtml = rowMatch[1];
    const cells = extractCells(rowHtml);
    if (cells.length < 2) continue;
    if (cells.every((c) => c.trim() === "") || !cells.some((c) => c.trim().length >= 10)) continue;
    const first = cells[0].trim();
    const isHeader =
      first.length < 30 &&
      /^(título|numero|número|data|entidade|categoria|relatório|relatorio)$/i.test(first);
    if (isHeader) continue;
    const rec = buildRecordFromCells(cells, rowHtml);
    if (rec) records.push(rec);
  }
  return records;
}

// ── Estratégia 3: blocos genéricos ────────────────────────────────────────────

function parseBlockDivs(html: string): AuditRecord[] {
  const records: AuditRecord[] = [];
  const blockRe = /<(?:div|article)[^>]*class="[^"]*(?:relatorio|report|item)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|article)>/gi;
  let bm: RegExpExecArray | null;
  while ((bm = blockRe.exec(html)) !== null) {
    const rec = buildRecordFromBlock(bm[1]);
    if (rec) records.push(rec);
  }
  return records;
}

// ── Helpers de parse ──────────────────────────────────────────────────────────

function extractCells(rowHtml: string): string[] {
  const cells: string[] = [];
  const cellRe = /<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi;
  let m: RegExpExecArray | null;
  while ((m = cellRe.exec(rowHtml)) !== null) {
    cells.push(stripTags(m[1]).trim());
  }
  return cells;
}

function buildRecordFromCells(cells: string[], rowHtml: string): AuditRecord | null {
  const byLen = [...cells].sort((a, b) => b.length - a.length);
  const title = byLen[0];
  if (!title || title.length < 5) return null;

  const reportNum = extractReportNum(cells.join(" ")) ?? extractReportNum(title);
  const date = extractDate(cells.join(" "));
  const url = extractHref(rowHtml);
  const entity = cells.find((c) => c !== title && !isDateLike(c) && !isNumLike(c) && c.length > 3) ?? null;
  const category = inferCategory(title, cells);

  const id = makeId(reportNum, title, date);
  return {
    id, title,
    reportNum: reportNum ?? null,
    date: date ?? null,
    entity: entity ?? null,
    category: category ?? null,
    summary: null,
    url: url ? resolveUrl(url) : null,
    raw: { cells, url },
  };
}

function buildRecordFromBlock(blockHtml: string): AuditRecord | null {
  const title = extractFirstHeading(blockHtml) ?? stripTags(blockHtml).slice(0, 200).trim();
  if (!title || title.length < 5) return null;

  const text = stripTags(blockHtml);
  const reportNum = extractReportNum(text);
  const date = extractDate(text);
  const url = extractHref(blockHtml);
  const category = inferCategory(title, []);

  const id = makeId(reportNum, title, date);
  return {
    id, title,
    reportNum: reportNum ?? null,
    date: date ?? null,
    entity: null,
    category: category ?? null,
    summary: null,
    url: url ? resolveUrl(url) : null,
    raw: { source: "block" },
  };
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"')
    .replace(/&#8211;|&#8212;|&ndash;|&mdash;/g, "–")
    .replace(/\s+/g, " ");
}

function extractHref(html: string): string | null {
  const m = html.match(/href="([^"]+)"/i) ?? html.match(/href='([^']+)'/i);
  return m ? m[1] : null;
}

function extractFirstHeading(html: string): string | null {
  const m = html.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
  return m ? stripTags(m[1]).trim() : null;
}

function extractReportNum(text: string): string | null {
  // "Relatório nº 01/2025-FC" | "n.º 12/2023" | "12/2023" | "nº 5/2022"
  // Aceita sufixo "-FC", "-2s", etc. após o número
  const m =
    text.match(/n[º\.°]?\s*(\d{1,4}\/20\d{2})(?:-[A-Za-z0-9]+)?/i) ??
    text.match(/\b(\d{1,4}\/20\d{2})\b/);
  return m ? m[1] : null;
}

const MONTHS: Record<string, string> = {
  janeiro: "01", fevereiro: "02", março: "03", marco: "03",
  abril: "04", maio: "05", junho: "06", julho: "07", agosto: "08",
  setembro: "09", outubro: "10", novembro: "11", dezembro: "12",
};

function extractDate(text: string): string | null {
  // aaaa-mm-dd
  let m = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  // aaaa.mm.dd (formato tc-date)
  m = text.match(/\b(20\d{2})\.(\d{2})\.(\d{2})\b/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  // dd/mm/aaaa
  m = text.match(/\b(\d{1,2})\/(\d{2})\/(20\d{2})\b/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;

  // "15 de março de 2023"
  const ptRe = /(\d{1,2})\s+de\s+([a-záéíóúç]+)\s+de\s+(20\d{2})/i;
  m = text.match(ptRe);
  if (m) {
    const mo = MONTHS[m[2].toLowerCase()];
    if (mo) return `${m[3]}-${mo}-${m[1].padStart(2, "0")}`;
  }

  // só ano — "2023"
  m = text.match(/\b(20\d{2})\b/);
  if (m) return `${m[1]}-01-01`;

  return null;
}

function isDateLike(s: string): boolean {
  return /\d{1,2}[\/\-]\d{2}[\/\-]\d{2,4}/.test(s) || /^20\d{2}$/.test(s.trim());
}

function isNumLike(s: string): boolean {
  return /^\d{1,4}\/20\d{2}$/.test(s.trim()) || /^n[º°]/.test(s.trim().toLowerCase());
}

function inferCategory(title: string, cells: string[]): string | null {
  const hay = (title + " " + cells.join(" ")).toLowerCase();
  if (hay.includes("parecer") && (hay.includes("dge") || hay.includes("conta") || hay.includes("estado"))) return "Parecer sobre Conta";
  if (hay.includes("parecer")) return "Parecer";
  if (hay.includes("auditoria") && hay.includes("desempenho")) return "Auditoria de Desempenho";
  if (hay.includes("auditoria") && hay.includes("financeira")) return "Auditoria Financeira";
  if (hay.includes("auditoria")) return "Auditoria";
  if (hay.includes("relatório") || hay.includes("relatorio")) return "Relatório";
  return null;
}

function extractEntityFromTitle(title: string): string | null {
  // "Auditoria à/ao <Entidade>" or "... – <Entidade>"
  const mAo = title.match(/auditoria\s+(?:à|ao|aos|às|a)\s+(.+?)(?:\s+–|\s*$)/i);
  if (mAo && mAo[1].length > 3) return mAo[1].trim();
  const mDash = title.match(/–\s+(.+)$/);
  if (mDash && mDash[1].length > 3 && mDash[1].length < 120) return mDash[1].trim();
  return null;
}

function makeId(reportNum: string | null | undefined, title: string, date: string | null | undefined): string {
  if (reportNum) return `tc:${reportNum.replace(/\//g, "-")}`;
  // hash djb2 sobre título+data
  const s = (title + (date ?? "")).slice(0, 120);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return `tc:${(h >>> 0).toString(16)}`;
}

function resolveUrl(href: string): string {
  if (href.startsWith("http")) return href;
  if (href.startsWith("/")) return BASE_URL + href;
  return `${BASE_URL}/${href}`;
}

// ── Fetch real (tolerante a falhas) ───────────────────────────────────────────

/** Número máximo de anos a tentar (defensivo). */
const MAX_YEARS = 5;

/**
 * Obtém relatórios de auditoria do Tribunal de Contas.
 * Fluxo: Anos.aspx → extrai anos disponíveis → detalhe.aspx?dset=YYYY para cada ano.
 * Tolerante a falhas de rede/HTML inesperado — devolve [] em caso de erro total.
 * Estado: [scraping/funcional]
 */
export async function fetchReports(maxYears = MAX_YEARS): Promise<AuditRecord[]> {
  const all: AuditRecord[] = [];
  try {
    // 1. Obter lista de anos disponíveis
    const anosHtml = await fetchPage(ANOS_URL);
    if (!anosHtml) return [];

    const years = extractAvailableYears(anosHtml);
    const yearsToFetch = years.slice(0, maxYears);

    // 2. Para cada ano, buscar o detalhe
    for (const year of yearsToFetch) {
      try {
        const html = await fetchPage(YEAR_URL(year));
        if (!html) continue;
        const batch = parseReports(html);
        all.push(...batch);
      } catch {
        // falha num ano não derruba o resto
      }
    }
  } catch {
    // Falha de rede — devolve o que tiver
  }
  return all;
}

/**
 * Extrai anos disponíveis do HTML da página Anos.aspx.
 * Procura padrões "dset=YYYY" e retorna por ordem descendente.
 */
export function extractAvailableYears(html: string): number[] {
  const years = new Set<number>();
  const re = /dset=(\d{4})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const y = parseInt(m[1], 10);
    if (y >= 2000 && y <= 2100) years.add(y);
  }
  return [...years].sort((a, b) => b - a);
}

async function fetchPage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "Accept": "text/html",
        "User-Agent": "Mountain-OSINT/1.0 (transparencia.pt)",
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}
