/**
 * Conector para o Tribunal de Contas (tcontas.pt).
 * O site serve HTML; o parser extrai relatórios/auditorias da listagem.
 * Estado: [scraping/verificar] — seletores afinados contra snapshot real;
 * o fetch real é tolerante a falhas (try/catch → []).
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

// ── URL base ────────────────────────────────────────────────────────────────
const BASE_URL = "https://www.tcontas.pt";
// Listagem de relatórios e pareceres — página paginável.
const LIST_URL = `${BASE_URL}/pt-pt/PresentacaoOrganizacao/RelatoriosPareceresAcordaos/Relatorios/Pages/Relatorios.aspx`;

// ── Parser puro (sem I/O) ─────────────────────────────────────────────────

/**
 * Extrai registos de auditoria a partir de HTML da listagem do Tribunal de Contas.
 * Defensivo: ignora linhas malformadas, nunca lança exceção.
 */
export function parseReports(html: string): AuditRecord[] {
  const records: AuditRecord[] = [];

  // Estratégia 1: tabela de listagem (<table …>) com linhas de relatórios.
  // O TC usa um SharePoint list view; cada <tr> tem células com título, data, etc.
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(html)) !== null) {
    const rowHtml = rowMatch[1];
    const cells = extractCells(rowHtml);
    if (cells.length < 2) continue;

    // Ignora linhas vazias
    if (cells.every((c) => c.trim() === "") || !cells.some((c) => c.trim().length >= 10)) continue;
    // Ignora cabeçalhos — célula curta (< 30 chars) que é exatamente uma palavra de cabeçalho
    const first = cells[0].trim();
    const isHeader =
      first.length < 30 &&
      /^(título|numero|número|data|entidade|categoria|relatório|relatorio)$/i.test(first);
    if (isHeader) continue;

    const rec = buildRecordFromCells(cells, rowHtml);
    if (rec) records.push(rec);
  }

  // Estratégia 2: blocos de artigo/div com classe de relatório (fallback para
  // outras estruturas de página do TC).
  if (records.length === 0) {
    const blockRe = /<(?:div|article)[^>]*class="[^"]*(?:relatorio|report|item)[^"]*"[^>]*>([\s\S]*?)<\/(?:div|article)>/gi;
    let bm: RegExpExecArray | null;
    while ((bm = blockRe.exec(html)) !== null) {
      const rec = buildRecordFromBlock(bm[1]);
      if (rec) records.push(rec);
    }
  }

  return records;
}

// ── Helpers de parse ──────────────────────────────────────────────────────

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
  // Heurística: a célula mais longa costuma ser o título.
  const byLen = [...cells].sort((a, b) => b.length - a.length);
  const title = byLen[0];
  if (!title || title.length < 5) return null;

  // Número do relatório — padrão "nn/YYYY" ou "Relatório nº nn/YYYY"
  const reportNum = extractReportNum(cells.join(" ")) ?? extractReportNum(title);

  // Data — procura padrão dd/mm/aaaa ou aaaa-mm-dd
  const date = extractDate(cells.join(" "));

  // Link
  const url = extractHref(rowHtml);

  // Entidade auditada — célula após o título que não seja data/nº
  const entity = cells.find((c) => c !== title && !isDateLike(c) && !isNumLike(c) && c.length > 3) ?? null;

  // Categoria — infere do título ou de célula dedicada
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
  return html.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ");
}

function extractHref(html: string): string | null {
  const m = html.match(/href="([^"]+)"/i);
  return m ? m[1] : null;
}

function extractFirstHeading(html: string): string | null {
  const m = html.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
  return m ? stripTags(m[1]).trim() : null;
}

function extractReportNum(text: string): string | null {
  // "Relatório n.º 12/2023" | "12/2023" | "nº 5/2022"
  const m = text.match(/n[º\.°]?\s*(\d{1,4}\/20\d{2})/i) ?? text.match(/\b(\d{1,4}\/20\d{2})\b/);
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

function makeId(reportNum: string | null | undefined, title: string, date: string | null | undefined): string {
  if (reportNum) return `tc:${reportNum.replace(/\//g, "-")}`;
  // hash simples (djb2) sobre título+data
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

// ── Fetch real (tolerante a falhas) ──────────────────────────────────────

/** Número máximo de páginas a tentar (defensivo). */
const MAX_PAGES = 20;

/**
 * Obtém relatórios do Tribunal de Contas.
 * Tolerante a falhas de rede/HTML inesperado — devolve [] em caso de erro.
 * Estado: [scraping/verificar]
 */
export async function fetchReports(maxPages = MAX_PAGES): Promise<AuditRecord[]> {
  const all: AuditRecord[] = [];
  try {
    for (let page = 0; page < maxPages; page++) {
      const url = page === 0 ? LIST_URL : `${LIST_URL}?Pagina=${page + 1}`;
      const html = await fetchPage(url);
      if (!html) break;

      const batch = parseReports(html);
      if (batch.length === 0) break;  // sem mais resultados
      all.push(...batch);

      // Sem link para página seguinte → fim
      if (!hasNextPage(html, page + 1)) break;
    }
  } catch {
    // Falha de rede — devolve o que tiver
  }
  return all;
}

async function fetchPage(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "Accept": "text/html", "User-Agent": "Mountain-OSINT/1.0 (transparencia.pt)" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

function hasNextPage(html: string, nextPageNum: number): boolean {
  // Verifica se há link para a próxima página no HTML
  return html.includes(`Pagina=${nextPageNum + 1}`) || html.includes("Próxima") || html.includes("Next");
}
