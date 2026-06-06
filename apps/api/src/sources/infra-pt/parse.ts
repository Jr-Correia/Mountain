/**
 * Mapper PURO (zero IO, zero rede, zero BD, zero XLSX) para o dataset
 * "Estações e Apeadeiros" da Infraestruturas de Portugal (IP, S.A.), publicado
 * em dados.gov.pt (org infraestruturas-de-portugal-s-a-1).
 *
 * Opera sobre a matriz 2D (string[][]) que o conector extrai da 1.ª sheet com
 * XLSX.utils.sheet_to_json(header:1). Resolve as colunas pelos NOMES reais do
 * cabeçalho (robusto a reordenação), não por índice fixo.
 *
 * Cabeçalho REAL (verificado ao vivo 2026-06-06):
 *   Designação | Estado | Desiggrupo | Designação Linha | Freguesia | Município | Distrito
 *
 * O XLSX NÃO traz coordenadas — lat/lng ficam null (a geometria vive nos
 * shapefiles .zip, que o conector só arquiva, não parseia).
 *
 * id determinístico e único por (kind, name, line):
 *   "ip:estacoes:<slug(kind)>:<slug(name)>:<slug(line)>"
 */

// ── tipo de domínio (espelha a linha de infra_network) ──────────────────────────

export interface InfraNetworkRow {
  id: string;
  source: "infraestruturas-portugal";
  dataset: "estacoes-e-apeadeiros";
  kind: string; // 'estação' | 'apeadeiro' | ... (Desiggrupo normalizado)
  name: string;
  line: string | null;
  status: string | null;
  parish: string | null;
  municipality: string | null;
  district: string | null;
  lat: number | null; // sempre null nesta fonte (sem geometria no XLSX)
  lng: number | null;
  raw: Record<string, string | null>;
}

// ── helpers puros ───────────────────────────────────────────────────────────────

/** Limpa uma célula: trim + colapsa vazios/sentinelas para null. */
function clean(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s && s !== "null" && s !== "N/D" && s !== "-" ? s : null;
}

/**
 * Slug ASCII estável (remove acentos, minúsculas, hífens). Usado SÓ para o id —
 * os campos guardados preservam acentuação/caixa originais.
 */
export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // remove diacríticos
    .toLowerCase()
    .replace(/['""`]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Normaliza o tipo (Desiggrupo) para minúsculas preservando o acento. */
export function normalizeKind(v: unknown): string {
  const s = clean(v);
  return s ? s.toLowerCase() : "outro";
}

/** Mapa header→índice (case/trim-insensível) a partir da linha de cabeçalho. */
function headerIndex(header: unknown[]): Map<string, number> {
  const idx = new Map<string, number>();
  header.forEach((h, i) => {
    const key = clean(h)?.toLowerCase();
    if (key && !idx.has(key)) idx.set(key, i);
  });
  return idx;
}

// Nomes de coluna reais (candidatos, por ordem de preferência) por campo.
const COLS = {
  name: ["designação", "designacao", "nome"],
  status: ["estado"],
  kind: ["desiggrupo", "tipo", "grupo"],
  line: ["designação linha", "designacao linha", "linha"],
  parish: ["freguesia"],
  municipality: ["município", "municipio", "concelho"],
  district: ["distrito"],
} as const;

function resolveCol(idx: Map<string, number>, candidates: readonly string[]): number {
  for (const c of candidates) {
    const i = idx.get(c);
    if (i != null) return i;
  }
  return -1;
}

// ── mapper principal ─────────────────────────────────────────────────────────────

/**
 * Converte a matriz 2D (1.ª linha = cabeçalho) numa lista de InfraNetworkRow.
 * Puro. Ignora linhas sem nome (vazias / continuação). Tolerante a matriz vazia.
 */
export function mapInfraEstacoes(matrix: string[][]): InfraNetworkRow[] {
  if (!Array.isArray(matrix) || matrix.length < 2) return [];

  const header = matrix[0];
  const idx = headerIndex(header);

  const cName = resolveCol(idx, COLS.name);
  const cStatus = resolveCol(idx, COLS.status);
  const cKind = resolveCol(idx, COLS.kind);
  const cLine = resolveCol(idx, COLS.line);
  const cParish = resolveCol(idx, COLS.parish);
  const cMuni = resolveCol(idx, COLS.municipality);
  const cDistrict = resolveCol(idx, COLS.district);

  // Sem coluna de nome não há chave útil — devolve vazio (defensivo).
  if (cName < 0) return [];

  const headerKeys = header.map((h) => clean(h) ?? "");
  const out: InfraNetworkRow[] = [];

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (!Array.isArray(row)) continue;

    const name = clean(row[cName]);
    if (!name) continue; // linha sem nome → ignorar

    const kind = normalizeKind(cKind >= 0 ? row[cKind] : null);
    const line = cLine >= 0 ? clean(row[cLine]) : null;
    const status = cStatus >= 0 ? clean(row[cStatus]) : null;
    const parish = cParish >= 0 ? clean(row[cParish]) : null;
    const municipality = cMuni >= 0 ? clean(row[cMuni]) : null;
    const district = cDistrict >= 0 ? clean(row[cDistrict]) : null;

    // raw: header→valor (preserva o registo cru para independência de terceiros).
    const raw: Record<string, string | null> = {};
    for (let c = 0; c < headerKeys.length; c++) {
      const key = headerKeys[c];
      if (key) raw[key] = clean(row[c]);
    }

    const id = [
      "ip:estacoes",
      slugify(kind),
      slugify(name),
      line ? slugify(line) : "sem-linha",
    ].join(":");

    out.push({
      id,
      source: "infraestruturas-portugal",
      dataset: "estacoes-e-apeadeiros",
      kind,
      name,
      line,
      status,
      parish,
      municipality,
      district,
      lat: null,
      lng: null,
      raw,
    });
  }

  return out;
}
