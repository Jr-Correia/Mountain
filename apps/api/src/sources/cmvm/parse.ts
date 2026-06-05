/**
 * Parser PURO (sem IO) do CMVM — Portal do Investidor / SDI.
 *
 * Cobre as listas de entidades NÃO autorizadas (fraud-alert gold), em dois layouts
 * REAIS confirmados por recon live (2026-06-05):
 *
 *   1. Alertas CMVM  — cards OutSystems "GCCardLayout":
 *        <div class="gc-card-layout">
 *          <div class="gc-date"><span class="gc-date__day">19</span>
 *               <span class="gc-date__month">Jan</span><span class="gc-date__year">2026</span></div>
 *          <div class="gc-card-layout__title"><span>CMVM alerta os investidores sobre a <Entidade></span></div>
 *        </div>
 *
 *   2. Alertas de outras autoridades (ESMA/IOSCO) — tabela paginada:
 *        <tr class="table-row">
 *          <td data-header="Data"><span>22-05-2026</span></td>
 *          <td data-header="Autoridade de supervisão"><span>FCA - ...</span></td>
 *          <td data-header="Entidade"><span>...</span></td>
 *          <td data-header="Site"><a href="https://...">link</a></td>
 *          <td data-header="Anexo"><span>-</span></td>
 *        </tr>
 *
 * Devolve linhas no formato RegulatedEntity (category='nao-autorizado').
 * O ficheiro é IMPORT-FREE de propósito (o tipo é re-declarado localmente como
 * estrutura) para o manter testável sem ligar a BD/repo.
 */

// Estrutura espelhada de RegulatedEntity (repo/regulated-entities.ts) — sem imports.
export interface ParsedRegulatedEntity {
  id: string;
  regulator: string;
  category: string;
  entityName: string | null;
  nif: string | null;
  status: string | null;
  detail: Record<string, unknown> | null;
  url: string | null;
  raw: Record<string, unknown>;
}

// ── Auto-deteção de layout ────────────────────────────────────────────────────

/**
 * Faz parse de uma página de alertas do CMVM, detetando automaticamente se é a
 * lista de cards (alertas CMVM) ou a tabela (alertas de outras autoridades).
 */
export function parseCmvmAlertas(html: string): ParsedRegulatedEntity[] {
  if (!html) return [];
  // Layout de tabela: tem <td data-header="Entidade"> ou cabeçalho "Autoridade de supervisão"
  if (/data-header=["']?Entidade/i.test(html) || /Autoridade de supervis/i.test(html)) {
    const table = parseCmvmAlertasOutrasAutoridades(html);
    if (table.length > 0) return table;
  }
  // Layout de cards
  const cards = parseCmvmAlertasCmvm(html);
  if (cards.length > 0) return cards;
  // Fallback: tentar tabela mesmo que a deteção acima não tenha disparado
  return parseCmvmAlertasOutrasAutoridades(html);
}

// ── Layout 1: cards de alertas CMVM ───────────────────────────────────────────

/**
 * Parse da lista de cards "GCCardLayout" de alertas emitidos pela CMVM.
 * Cada card = uma entidade não autorizada (alerta).
 */
export function parseCmvmAlertasCmvm(html: string): ParsedRegulatedEntity[] {
  if (!html) return [];
  const out: ParsedRegulatedEntity[] = [];
  const seen = new Set<string>();

  // Cada card está num <div ... class="...gc-card-layout..."> ... </div>.
  // Usamos uma divisão pelos marcadores "gc-card-layout" e parse local do bloco.
  const cardRe = /class="[^"]*gc-card-layout(?![^"]*__)[^"]*"[^>]*>([\s\S]*?)(?=class="[^"]*gc-card-layout(?![^"]*__)|<\/table>|$)/g;
  let m: RegExpExecArray | null;
  while ((m = cardRe.exec(html)) !== null) {
    const block = m[1];
    const rec = buildCardRecord(block);
    if (!rec) continue;
    if (seen.has(rec.id)) {
      rec.id = dedupeId(rec.id, seen);
    }
    seen.add(rec.id);
    out.push(rec);
  }
  return out;
}

function buildCardRecord(block: string): ParsedRegulatedEntity | null {
  // Título: dentro de class="gc-card-layout__title" → texto do <span>
  const titleM = block.match(/class="[^"]*gc-card-layout__title[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
  const titleRaw = titleM ? stripTags(titleM[1]).trim() : "";
  if (!titleRaw || titleRaw.length < 3) return null;

  const entityName = cleanAlertTitle(titleRaw);
  if (!entityName) return null;

  // Data: gc-date__day / __month / __year
  const day = matchClassText(block, "gc-date__day");
  const month = matchClassText(block, "gc-date__month");
  const year = matchClassText(block, "gc-date__year");
  const alertDate = isoFromPtParts(day, month, year);

  const id = makeId("nao-autorizado", entityName, alertDate ?? "");
  return {
    id,
    regulator: "CMVM",
    category: "nao-autorizado",
    entityName,
    nif: null,
    status: "alerta",
    detail: {
      authority: "CMVM",
      alertDate: alertDate ?? null,
      source: "Portal do Investidor — Alertas CMVM",
    },
    url: null,
    raw: { title: titleRaw, day, month, year },
  };
}

/**
 * Remove o prefixo "CMVM alerta os investidores sobre [a|o|as|os] " do título,
 * deixando apenas o nome da entidade/pessoa.
 */
export function cleanAlertTitle(title: string): string {
  let t = title.replace(/\s+/g, " ").trim();
  // remove prefixo, com ou sem artigo
  t = t.replace(/^CMVM\s+alerta\s+os\s+investidores\s+sobre\s+(?:as?\s+|os\s+)?/i, "");
  return t.trim();
}

// ── Layout 2: tabela de alertas de outras autoridades ─────────────────────────

/**
 * Parse da tabela paginada de alertas emitidos por autoridades congéneres (ESMA/IOSCO).
 * Colunas: Data | Autoridade de supervisão | Entidade | Site | Anexo.
 */
export function parseCmvmAlertasOutrasAutoridades(html: string): ParsedRegulatedEntity[] {
  if (!html) return [];
  const out: ParsedRegulatedEntity[] = [];
  const seen = new Set<string>();

  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(html)) !== null) {
    const rowHtml = m[1];
    // só linhas com células <td> (ignora cabeçalho <th>)
    if (!/<td/i.test(rowHtml)) continue;
    const rec = buildTableRecord(rowHtml);
    if (!rec) continue;
    if (seen.has(rec.id)) rec.id = dedupeId(rec.id, seen);
    seen.add(rec.id);
    out.push(rec);
  }
  return out;
}

function buildTableRecord(rowHtml: string): ParsedRegulatedEntity | null {
  // Preferimos mapear por data-header (estrutura OutSystems estável).
  const byHeader = (header: string): string | null => {
    const re = new RegExp(
      `<td[^>]*data-header=["']?${escapeReg(header)}["']?[^>]*>([\\s\\S]*?)<\\/td>`,
      "i",
    );
    const mm = rowHtml.match(re);
    return mm ? stripTags(mm[1]).replace(/\s+/g, " ").trim() : null;
  };

  let dateRaw = byHeader("Data");
  let authority = byHeader("Autoridade de supervisão") ?? byHeader("Autoridade");
  let entityName = byHeader("Entidade");

  // Fallback posicional se não houver data-header (estrutura antiga / variante).
  if (entityName == null && authority == null && dateRaw == null) {
    const cells = extractCells(rowHtml);
    if (cells.length < 3) return null;
    dateRaw = cells[0] ?? null;
    authority = cells[1] ?? null;
    entityName = cells[2] ?? null;
  }

  if (!entityName || entityName.length < 2 || entityName === "-") return null;

  // URL externa: <td data-header="Site"> contém <a href="...">
  const siteCellM = rowHtml.match(
    /<td[^>]*data-header=["']?Site["']?[^>]*>([\s\S]*?)<\/td>/i,
  );
  let url: string | null = null;
  const hrefSource = siteCellM ? siteCellM[1] : rowHtml;
  const hrefM = hrefSource.match(/href=["']([^"']+)["']/i);
  if (hrefM && /^https?:\/\//i.test(hrefM[1])) url = hrefM[1];

  const alertDate = isoFromDmy(dateRaw);

  const id = makeId("nao-autorizado", `${authority ?? ""}|${entityName}`, alertDate ?? dateRaw ?? "");
  return {
    id,
    regulator: "CMVM",
    category: "nao-autorizado",
    entityName,
    nif: null,
    status: "alerta",
    detail: {
      authority: authority ?? null,
      alertDate: alertDate ?? null,
      source: "Portal do Investidor — Alertas de outras autoridades (ESMA/IOSCO)",
    },
    url,
    raw: { date: dateRaw, authority, entity: entityName, site: url },
  };
}

// ── Helpers puros ─────────────────────────────────────────────────────────────

function matchClassText(html: string, cls: string): string {
  const re = new RegExp(`class="[^"]*${cls}[^"]*"[^>]*>([\\s\\S]*?)<\\/span>`, "i");
  const m = html.match(re);
  return m ? stripTags(m[1]).trim() : "";
}

function extractCells(rowHtml: string): string[] {
  const cells: string[] = [];
  const cellRe = /<td[^>]*>([\s\S]*?)<\/td>/gi;
  let m: RegExpExecArray | null;
  while ((m = cellRe.exec(rowHtml)) !== null) {
    cells.push(stripTags(m[1]).replace(/\s+/g, " ").trim());
  }
  return cells;
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#8217;|&rsquo;/g, "’")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function escapeReg(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Meses PT (abreviados, como aparecem nos cards: Jan, Fev, Mar, ...).
const PT_MONTHS: Record<string, string> = {
  jan: "01", fev: "02", mar: "03", abr: "04", mai: "05", jun: "06",
  jul: "07", ago: "08", set: "09", out: "10", nov: "11", dez: "12",
  // nomes completos (defensivo)
  janeiro: "01", fevereiro: "02", "março": "03", marco: "03", abril: "04",
  maio: "05", junho: "06", julho: "07", agosto: "08", setembro: "09",
  outubro: "10", novembro: "11", dezembro: "12",
};

/** "19" + "Jan" + "2026" → "2026-01-19". */
export function isoFromPtParts(day: string, month: string, year: string): string | null {
  const d = (day || "").trim().replace(/\D/g, "");
  const y = (year || "").trim().replace(/\D/g, "");
  const mo = PT_MONTHS[(month || "").trim().toLowerCase().slice(0, 3)] ??
             PT_MONTHS[(month || "").trim().toLowerCase()];
  if (!d || !y || !mo) return null;
  if (y.length !== 4) return null;
  return `${y}-${mo}-${d.padStart(2, "0")}`;
}

/** "22-05-2026" (dd-mm-aaaa) ou "22/05/2026" → "2026-05-22". */
export function isoFromDmy(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (!m) {
    // já em ISO?
    const iso = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return iso ? iso[0] : null;
  }
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

/** Slug determinístico [a-z0-9-] a partir de texto (normaliza acentos). */
export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function makeId(category: string, name: string, extra: string): string {
  const base = slugify(name) || hash(name);
  // inclui um pequeno hash do (name+extra) para distinguir homónimos com datas diferentes
  const h = hash(`${name}|${extra}`);
  return `cmvm:${category}:${base}-${h}`;
}

function dedupeId(id: string, seen: Set<string>): string {
  let i = 2;
  let next = `${id}-${i}`;
  while (seen.has(next)) {
    i++;
    next = `${id}-${i}`;
  }
  return next;
}

/** djb2 → hex curto (estável e determinístico). */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(16).slice(0, 8);
}
