/**
 * Parser PURO (sem IO) do "Registo de Eleitos Locais" (SIREL / SGMAI).
 *
 * Fonte:  www.sg.mai.gov.pt → Administração Eleitoral → Autarquias →
 *         "Registo de Eleitos Locais". Os ficheiros são PDF:
 *           - ListaPresidentesCM.pdf  (Presidentes de Câmara Municipal)
 *           - ListaPresidentesJF.pdf  (Presidentes de Junta de Freguesia)
 *         O conetor converte cada PDF em TEXTO com layout preservado
 *         (`pdftotext -layout -enc UTF-8`); este parser opera sobre esse texto.
 *
 * Formato do texto de layout (colunas alinhadas por espaços):
 *
 *   Câmara Municipal (CM):
 *     DISTRITO DE AVEIRO                                   SIREL - …
 *
 *                       Município            Presidente            Força política
 *                                                      PPD/PSD.MPT          ← linha-fantasma (coligação), IGNORAR
 *     ÁGUEDA            JORGE HENRIQUE …               CDS-PP
 *     ÍLHAVO            RUI MANUEL …                              ← sem partido
 *     MEALHADA          a)                                       ← "a)" = não comunicado
 *
 *   Junta de Freguesia (JF):
 *     DISTRITO DE AVEIRO          Concelho de ÁGUEDA              SIREL - …
 *
 *                       Freguesia            Presidente            Força política
 *     Borralha          JORGE DA SILVA MENDES               PPD/PSD.MPT
 *
 * Saída: EleitoRow[] — uma linha por eleito (PERSON ↔ MUNICÍPIO [↔ FREGUESIA] ↔ PARTIDO).
 *        Liga-se a politicians.name / company_officers.person_name (person_name),
 *        a muni_crosswalk (municipality) e a um período (mandate_start/end, do contexto).
 */

export interface EleitoRow {
  id: string;
  personName: string | null; // null quando "a)" (não comunicado)
  party: string | null;
  office: string;            // ex.: "presidente_camara_municipal"
  municipality: string;      // sempre presente (do row ou do cabeçalho "Concelho de")
  parish: string | null;     // freguesia (apenas no formato JF)
  district: string | null;
  electionType: string;      // ex.: "autarquicas"
  mandateStart: string | null; // ISO "YYYY-MM-DD" (do contexto/options)
  mandateEnd: string | null;
  url: string | null;
  raw: Record<string, unknown>;
}

export interface ParseEleitosOptions {
  office: string;
  electionType: string;
  sourceUrl: string;
  mandateStart?: string | null;
  mandateEnd?: string | null;
}

// ── helpers (import-free) ─────────────────────────────────────────────────────

/** Normaliza espaços (mantém acentos/maiúsculas). */
function squish(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/**
 * Slug ASCII minimal para compor ids estáveis (sem dependências).
 * Remove diacríticos via NFD e mantém [a-z0-9]; o resto vira "-".
 */
function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// Marcadores de cabeçalho/rodapé que NÃO são linhas de dados.
const NOISE_RE =
  /^(SIREL\b|Dados à data|Página\s+\d|a\)\s*Informação|Distribuição|Continua|Total\b)/i;

// Cabeçalho de tabela ("Freguesia"/"Município" + "Presidente" + "Força política").
const TABLE_HEADER_RE = /\b(Freguesia|Munic[íi]pio)\b.*\bPresidente\b.*\bForça\b/i;

// Placeholder de "informação não comunicada".
const NOT_REPORTED_RE = /^a\)\s*$/;

// As linhas-fantasma de coligação aparecem MUITO indentadas (coluna ≳ 50) e
// contêm apenas o token de partido. As linhas de dados começam na coluna 0.
const DATA_ROW_MAX_INDENT = 20;

// Um token de "força política" é composto por siglas (letras/dígitos), separadas
// por "." ou "/" ou "-", em maiúsculas. Ex.: PS, PPD/PSD, PPD/PSD.CDS-PP, PCP-PEV,
// CDS-PP.PPD/PSD, DESCONHECIDO.
const PARTY_TOKEN_RE = /^[A-ZÀ-Þ0-9][A-ZÀ-Þ0-9./\- ]*$/;

/**
 * Tenta extrair (district, municipality) de uma linha de cabeçalho.
 * Devolve {} se a linha não for um cabeçalho de distrito/concelho.
 *
 * Formas reconhecidas:
 *   "DISTRITO DE AVEIRO          Concelho de ÁGUEDA   SIREL - …"
 *   "DISTRITO DE BEJA            SIREL - …"
 *   "Região Autónoma da Madeira  …"
 *   "Região Autónoma dos Açores  …"
 */
function parseHeader(line: string): { district?: string; municipality?: string } {
  const out: { district?: string; municipality?: string } = {};

  // Concelho de <X> (formato JF) — apanhar antes de cortar o resto.
  const conc = line.match(/Concelho de\s+(.+?)\s{2,}|Concelho de\s+(.+)$/);
  if (conc) {
    const m = squish(conc[1] ?? conc[2] ?? "");
    if (m) out.municipality = m;
  }

  const dist = line.match(/DISTRITO DE\s+([A-ZÀ-Þ][A-ZÀ-Þ\s.-]*?)(?:\s{2,}|Concelho de|$)/);
  if (dist) {
    out.district = squish(dist[1]);
  } else {
    const ra = line.match(/Regi[ãa]o Aut[óo]noma d[oa]s?\s+([A-Za-zÀ-ÿ]+)/);
    if (ra) out.district = squish(`Região Autónoma ${ra[1]}`);
  }
  return out;
}

/**
 * Divide uma linha de dados em campos por runs de ≥2 espaços.
 * Devolve null se não parecer uma linha de dados.
 */
function splitFields(rawLine: string): string[] | null {
  // Indentação: linhas de dados começam quase na coluna 0.
  const leading = rawLine.length - rawLine.trimStart().length;
  if (leading > DATA_ROW_MAX_INDENT) return null;

  const fields = rawLine.trim().split(/\s{2,}/).map((f) => f.trim()).filter((f) => f.length > 0);
  return fields.length > 0 ? fields : null;
}

// ── parser principal ──────────────────────────────────────────────────────────

export function parseEleitos(
  text: string,
  opts: ParseEleitosOptions,
): EleitoRow[] {
  if (!text || !text.trim()) return [];

  const lines = text.split(/\r?\n/);
  const rows: EleitoRow[] = [];
  const seenIds = new Set<string>();

  let district: string | null = null;
  let headerMunicipality: string | null = null; // do "Concelho de …" (formato JF)
  const isJF = /freguesia/i.test(opts.office);

  for (const rawLine of lines) {
    const line = rawLine.replace(/ /g, " ");
    if (!line.trim()) continue;

    // 1) Cabeçalho de distrito/concelho? Atualiza contexto e continua.
    if (/DISTRITO DE|Concelho de|Regi[ãa]o Aut[óo]noma/i.test(line)) {
      const h = parseHeader(line);
      if (h.district) district = h.district;
      if (h.municipality) headerMunicipality = h.municipality;
      continue;
    }

    // 2) Ruído (SIREL, paginação, legenda, cabeçalho de tabela).
    if (NOISE_RE.test(line.trim())) continue;
    if (TABLE_HEADER_RE.test(line)) continue;

    // 3) Linha de dados?
    const fields = splitFields(line);
    if (!fields) continue;

    // Uma linha de dados real tem ≥2 campos: lugar + (nome|partido). Linhas com
    // um único campo são ruído (palavra solta) ou linha-fantasma de coligação.
    if (fields.length < 2) continue;

    // O 1.º campo é Freguesia (JF) ou Município (CM).
    const first = squish(fields[0]);

    // Rejeitar restos de cabeçalho que escaparam (ex.: "Município", "Presidente").
    if (/^(Freguesia|Munic[íi]pio|Presidente|Força( pol[íi]tica)?)$/i.test(first)) continue;

    // Rejeitar linha-fantasma: um único campo que é claramente um partido.
    if (fields.length === 1 && PARTY_TOKEN_RE.test(first) && first === first.toUpperCase() && first.length <= 30 && /[./-]/.test(first)) {
      continue;
    }

    // Determinar place / município / nome / partido.
    let parish: string | null = null;
    let municipality: string;
    let personName: string | null;
    let party: string | null = null;

    if (isJF) {
      // [freguesia, presidente, party?]
      parish = first;
      municipality = headerMunicipality ?? "";
      personName = fields[1] ? squish(fields[1]) : null;
      party = fields[2] ? squish(fields[2]) : null;
    } else {
      // CM: [municipio, presidente, party?]
      municipality = first;
      personName = fields[1] ? squish(fields[1]) : null;
      party = fields[2] ? squish(fields[2]) : null;
    }

    // "a)" no campo do nome = informação não comunicada.
    if (personName && NOT_REPORTED_RE.test(personName)) {
      personName = null;
      party = null;
    }

    // Precisamos sempre de um município (do row ou do cabeçalho).
    if (!municipality) continue;

    // Se não há município útil nem nome nem partido, ignora.
    if (!personName && !party && (isJF ? !parish : true) && !municipality) continue;

    // id determinístico: office + município + (freguesia|nome).
    const key = [opts.office, municipality, parish ?? "", personName ?? ""].join("|");
    let id = `sgmai-eleitos:${slug(key)}`;
    // Evita colisões raras (mesma chave) dentro do lote.
    if (seenIds.has(id)) {
      let n = 2;
      while (seenIds.has(`${id}-${n}`)) n++;
      id = `${id}-${n}`;
    }
    seenIds.add(id);

    rows.push({
      id,
      personName,
      party,
      office: opts.office,
      municipality,
      parish,
      district,
      electionType: opts.electionType,
      mandateStart: opts.mandateStart ?? null,
      mandateEnd: opts.mandateEnd ?? null,
      url: opts.sourceUrl ?? null,
      raw: {
        source: "sg.mai.gov.pt/SIREL",
        office: opts.office,
        district,
        municipality,
        parish,
        person_name: personName,
        party,
        fields,
      },
    });
  }

  return rows;
}
