/**
 * Parser puro do catálogo XML do INE (xml_indic.jsp).
 *
 * Sem dependências externas — usa regex tolerante sobre o XML repetitivo.
 * Cada <indicator id="...">...</indicator> é extraído como IneCatalogEntry.
 * Entradas sem <varcd> são silenciosamente ignoradas.
 *
 * Decodificação de entidades XML: &amp; &lt; &gt; &apos; &quot; e &#xNN; / &#NNN;
 * CDATA é desembrulhado antes da extração dos campos.
 */

export interface IneCatalogEntry {
  varcd: string;
  theme: string | null;
  subtheme: string | null;
  title: string | null;
  geoLevel: string | null;
  periodicity: string | null;
  lastPeriod: string | null;
  updatedDate: string | null;  // ISO YYYY-MM-DD
  jsonDatasetUrl: string | null;
  raw: Record<string, unknown>;
}

// ── desembrulhar CDATA e descodificar entidades XML ──────────────────────────

function unwrapCdata(s: string): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&#x([0-9A-Fa-f]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
}

function clean(s: string): string {
  return decodeEntities(unwrapCdata(s)).trim();
}

// ── extrai o texto de uma tag simples (primeira ocorrência no bloco) ─────────

function tagText(block: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = re.exec(block);
  return m ? clean(m[1]) || null : null;
}

// ── converte "DD-MM-YYYY" → "YYYY-MM-DD" (retorna null se inválido) ──────────

function parsePtDate(s: string): string | null {
  if (!s) return null;
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s.trim());
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

// ── parser principal ──────────────────────────────────────────────────────────

/**
 * Recebe XML completo do catálogo INE e devolve um array de IneCatalogEntry.
 * Tolerante: blocos mal-formados são silenciosamente ignorados.
 */
export function parseIneCatalog(xml: string): IneCatalogEntry[] {
  if (!xml) return [];

  const entries: IneCatalogEntry[] = [];

  // Extrai cada <indicator id="...">...</indicator>
  const indicatorRe = /<indicator\b[^>]*>([\s\S]*?)<\/indicator>/g;
  let m: RegExpExecArray | null;

  while ((m = indicatorRe.exec(xml)) !== null) {
    const block = m[1];

    // varcd é obrigatório
    const varcd = tagText(block, "varcd");
    if (!varcd) continue;

    // theme — pode haver múltiplos; usamos o primeiro
    const themeMatch = /<theme[^>]*>([\s\S]*?)<\/theme>/i.exec(block);
    const theme = themeMatch ? clean(themeMatch[1]) || null : null;

    // subtheme — pode haver múltiplos; usamos o primeiro
    const subthemeMatch = /<subtheme[^>]*>([\s\S]*?)<\/subtheme>/i.exec(block);
    const subtheme = subthemeMatch ? clean(subthemeMatch[1]) || null : null;

    const title = tagText(block, "title");
    const geoLevel = tagText(block, "geo_lastlevel");
    const periodicity = tagText(block, "periodicity");

    // lastPeriod está dentro de <dates><last_period_available>
    const lastPeriod = tagText(block, "last_period_available");

    // updatedDate está dentro de <dates><last_update> no formato DD-MM-YYYY
    const lastUpdateRaw = tagText(block, "last_update");
    const updatedDate = parsePtDate(lastUpdateRaw ?? "");

    // jsonDatasetUrl está dentro de <json><json_dataset>
    const jsonDatasetUrl = tagText(block, "json_dataset")?.trim() || null;

    const raw: Record<string, unknown> = {
      varcd,
      theme,
      subtheme,
      title,
      geoLevel,
      periodicity,
      lastPeriod,
      updatedDate,
      jsonDatasetUrl,
    };

    entries.push({
      varcd,
      theme,
      subtheme,
      title,
      geoLevel,
      periodicity,
      lastPeriod,
      updatedDate,
      jsonDatasetUrl,
      raw,
    });
  }

  return entries;
}
