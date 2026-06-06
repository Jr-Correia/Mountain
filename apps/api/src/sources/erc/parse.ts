/**
 * Parser PURO (sem IO de rede/disco) para o Registo de OCS da ERC.
 *
 * Fonte: ERC — Registo de Órgãos de Comunicação Social, publicado em Google
 *        Sheets públicas (uma folha por tipo de OCS). Export CSV:
 *        https://docs.google.com/spreadsheets/d/<id>/export?format=csv
 *        Listagem: https://www.erc.pt/pt/registo-de-ocs/listagem-de-registos-
 *
 * Input:  texto CSV bruto de uma folha de registo + metadados (tipo, url).
 * Output: MediaOwnership[] — para cada linha de registo emite:
 *           1) o OPERADOR (empresa titular do OCS)      role='operador'
 *           2) o RESPONSÁVEL DE PROGRAMAÇÃO (se houver)  role='responsável de programação'
 *           3) o RESPONSÁVEL DE INFORMAÇÃO (se houver)   role='responsável de informação'
 *         media_outlet = nome do serviço de programas / canal / publicação.
 *
 * As folhas têm layouts diferentes (linhas de título antes do cabeçalho, número
 * de colunas variável, nomes de coluna ligeiramente distintos). O parser deteta
 * o cabeçalho e mapeia colunas por correspondência aproximada de nome — tolerante.
 *
 * NOTA sobre cobertura: as participações qualificadas (≥5%), órgãos sociais
 * completos e fluxos financeiros declarados vivem na "Plataforma da Transparência"
 * (transparencia.erc.pt), que exige login e NÃO é pública. As colunas stake_pct /
 * declared_flow_eur ficam null aqui; são preenchidas se/quando uma fonte aberta
 * as disponibilizar. Ver migration 034 e docs/data-catalog.md.
 */

import { createHash } from "node:crypto";
import type { MediaOwnership } from "../../repo/media-ownership";

export interface ErcParseOpts {
  mediaType: string;   // 'televisao' | 'radio' | 'imprensa' | 'online' | …
  url: string;         // URL de origem (folha CSV)
  period?: string;     // default 'registo'
}

// ── CSV parser mínimo (import-free, RFC-4180-ish) ────────────────────────────

/** Faz parse de CSV com aspas, vírgulas e quebras de linha dentro de campos. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const n = text.length;

  while (i < n) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inQuotes = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') { inQuotes = true; i++; continue; }
    if (c === ",") { row.push(field); field = ""; i++; continue; }
    if (c === "\r") { i++; continue; }
    if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; i++; continue; }
    field += c; i++;
  }
  // último campo/linha
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

// ── normalização de texto para matching de colunas ──────────────────────────

/** Remove acentos, baixa caixa, colapsa espaços — para comparar nomes de coluna. */
function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Limpa e normaliza um valor de célula. */
function clean(v: string | undefined): string {
  return (v ?? "").replace(/\s+/g, " ").trim();
}

/** Um valor de "responsável" só conta se for um nome real (não '-', 'n/a', vazio). */
function isRealName(v: string): boolean {
  const t = clean(v);
  if (t.length < 3) return false;
  if (/^[-–—.\/]+$/.test(t)) return false;
  if (/^(n\/?a|na|sem|nd|n\.d\.|nao aplicavel|não aplicável)$/i.test(t)) return false;
  return true;
}

/** Normaliza um NIF: 9 dígitos ou null. */
function normalizeNif(v: string | undefined): string | null {
  if (!v) return null;
  const d = v.replace(/\D/g, "");
  return d.length === 9 ? d : null;
}

// ── deteção de cabeçalho e mapeamento de colunas ─────────────────────────────

interface ColMap {
  registo: number;
  operador: number;       // operador/empresa que detém o OCS (role='operador')
  prop: number;           // proprietária / NOME-DESIGNAÇÃO SOCIAL PROP (role='proprietário')
  outlet: number;         // serviço de programas / OCS / denominação / título
  respProg: number;       // RESPONSÁVEL DE PROGRAMAÇÃO / RESPONSÁVEL PELO CATÁLOGO
  respInfo: number;       // RESPONSÁVEL DE INFORMAÇÃO / DIRETOR INFORMAÇÃO
  diretor: number;        // DIRETOR (publicações periódicas)
  editor: number;         // EDITOR (publicações periódicas)
  titularidade: number;   // TITULARIDADE DAS PARTICIPAÇÕES (nomes dos titulares)
  distrito: number;
}

const NA = -1;

/** Encontra o índice da 1ª coluna cujo nome normalizado satisfaz o predicado. */
function findCol(hdr: string[], pred: (h: string) => boolean): number {
  for (let i = 0; i < hdr.length; i++) {
    if (pred(norm(hdr[i]))) return i;
  }
  return NA;
}

/**
 * Deteta a linha de cabeçalho (a 1ª linha que contém uma coluna "registo"
 * E uma coluna de designação social/operador ou de serviço de programas).
 * Devolve { headerIdx, cols } ou null.
 */
function detectHeader(rows: string[][]): { headerIdx: number; cols: ColMap } | null {
  const limit = Math.min(rows.length, 20);
  for (let i = 0; i < limit; i++) {
    const hdr = rows[i];
    const registo = findCol(hdr, (h) => h.includes("registo"));
    if (registo === NA) continue;

    const operador = findCol(
      hdr,
      (h) =>
        (h.includes("designacao social") && h.includes("operador")) ||
        h === "operador" ||
        h.startsWith("operador") ||
        (h.includes("designacao social") && !h.includes("prop")) ||
        h === "designacao" ||
        h === "denominacao" ||
        (h.includes("empresa") && h.includes("jornalistica")) ||
        h.includes("denominacao social"),
    );
    // Coluna de PROPRIETÁRIA / NOME-DESIGNAÇÃO SOCIAL PROP (distinta do operador).
    const prop = findCol(
      hdr,
      (h) =>
        h === "proprietario" ||
        (h.includes("designacao social") && h.includes("prop")) ||
        (h.includes("nome") && h.includes("designacao social")) ||
        (h.includes("nome") && h.includes("prop")),
    );
    const outlet = findCol(
      hdr,
      (h) =>
        h.includes("servico de programas") ||
        h.includes("nome de servico") ||
        h.includes("nome do servico") ||
        h.includes("designacao do sap") ||
        (h.includes("canal") && h.includes("programas")) ||
        h === "ocs" ||
        h.includes("titulo") ||
        h.includes("publicacao") ||
        h === "denominacao", // periódicas: a publicação É a denominação
    );

    // precisa de pelo menos um identificador de OCS/empresa para ser útil
    if (operador === NA && outlet === NA && prop === NA) continue;

    const cols: ColMap = {
      registo,
      operador,
      prop,
      outlet,
      respProg: findCol(
        hdr,
        (h) =>
          (h.includes("respons") && h.includes("programac")) ||
          (h.includes("respons") && h.includes("catalogo")),
      ),
      respInfo: findCol(
        hdr,
        (h) =>
          (h.includes("respons") && h.includes("informac")) ||
          (h.includes("diretor") && h.includes("informac")) ||
          (h.includes("director") && h.includes("informac")),
      ),
      diretor: findCol(
        hdr,
        (h) =>
          (h === "diretor" || h === "director") ||
          (h.startsWith("diretor") && !h.includes("informac") && !h.includes("adjunto")) ||
          (h.startsWith("director") && !h.includes("informac") && !h.includes("adjunto")),
      ),
      editor: findCol(hdr, (h) => h === "editor"),
      titularidade: findCol(
        hdr,
        (h) => h.includes("titularidade") && h.includes("particip"),
      ),
      distrito: findCol(hdr, (h) => h.includes("distrito") && !h.includes("licenciamento") && !h.includes("geografic")),
    };
    return { headerIdx: i, cols };
  }
  return null;
}

// ── id determinístico ────────────────────────────────────────────────────────

/**
 * Id estável: SHA-256(mediaType|registo|outlet|role|owner) truncado a 32 hex.
 */
export function ercRowId(
  mediaType: string,
  registo: string,
  outlet: string,
  role: string,
  owner: string,
): string {
  const key = [mediaType, registo, outlet.toUpperCase(), role, owner.toUpperCase()].join("|");
  return "erc:" + createHash("sha256").update(key).digest("hex").slice(0, 32);
}

// ── parser principal ─────────────────────────────────────────────────────────

export function parseErcRegisto(csv: string, opts: ErcParseOpts): MediaOwnership[] {
  if (!csv || !csv.trim()) return [];
  const rows = parseCsv(csv);
  const detected = detectHeader(rows);
  if (!detected) return [];

  const { headerIdx, cols } = detected;
  const period = opts.period ?? "registo";
  const out: MediaOwnership[] = [];

  const get = (r: string[], idx: number): string => (idx >= 0 ? clean(r[idx]) : "");

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r || r.every((c) => clean(c) === "")) continue;

    const registo = get(r, cols.registo);
    const operador = get(r, cols.operador);
    const prop = get(r, cols.prop);
    // outlet: serviço de programas / OCS; se ausente, cai para operador→prop.
    const outlet = get(r, cols.outlet) || operador || prop;
    const distrito = get(r, cols.distrito);

    // linha sem qualquer identificador de entidade → ignora (ruído / resumo)
    if (!operador && !outlet && !prop) continue;
    // linha sem registo E sem operador/prop → provável cabeçalho repetido
    if (!registo && !operador && !prop) continue;

    const baseRaw: Record<string, unknown> = {
      media_type: opts.mediaType,
      numero_registo: registo || null,
      operador: operador || null,
      proprietario: prop || null,
      outlet: outlet || null,
      distrito: distrito || null,
    };

    // emite uma linha (nome → role) deduplicando nomes vazios/'-'
    const emit = (name: string, role: string, organ: string | null) => {
      if (!isRealName(name)) return;
      out.push({
        id: ercRowId(opts.mediaType, registo, outlet, role, name),
        mediaOutlet: outlet || null,
        mediaNif: null, // NIF não consta nas folhas; enriquecimento futuro via entities
        ownerName: name,
        ownerNif: normalizeNif(name),
        stakePct: null,
        role,
        organ,
        declaredFlowEur: null,
        period,
        url: opts.url,
        raw: { ...baseRaw, role },
      });
    };

    // 1) OPERADOR (empresa que opera o OCS)
    if (operador) emit(operador, "operador", null);

    // 2) PROPRIETÁRIA (designação social proprietária — distinta do operador)
    if (prop && prop !== operador) emit(prop, "proprietário", null);

    // 3) RESPONSÁVEL DE PROGRAMAÇÃO / CATÁLOGO
    for (const name of splitNames(get(r, cols.respProg))) {
      emit(name, "responsável de programação", "Direção de Programação");
    }

    // 4) RESPONSÁVEL / DIRETOR DE INFORMAÇÃO
    for (const name of splitNames(get(r, cols.respInfo))) {
      emit(name, "responsável de informação", "Direção de Informação");
    }

    // 5) DIRETOR (publicações periódicas)
    for (const name of splitNames(get(r, cols.diretor))) {
      emit(name, "diretor", "Direção Editorial");
    }

    // 6) EDITOR (publicações periódicas)
    for (const name of splitNames(get(r, cols.editor))) {
      emit(name, "editor", "Direção Editorial");
    }

    // 7) TITULARIDADE DAS PARTICIPAÇÕES (titulares declarados — comunidades)
    for (const name of splitNames(get(r, cols.titularidade))) {
      emit(name, "titular", "Titularidade das participações");
    }
  }

  // Dedupe por id (mesmo operador repetido em vários canais do mesmo registo
  // colapsa-se quando outlet é igual; canais diferentes geram ids diferentes).
  const byId = new Map<string, MediaOwnership>();
  for (const o of out) byId.set(o.id, o);
  return [...byId.values()];
}

/** Separa nomes em campos tipo "Nome A; Nome B" ou "Nome A / Nome B". */
function splitNames(v: string): string[] {
  return clean(v)
    .split(/\s*[;\/]\s*/)
    .map((s) => clean(s))
    .filter((s) => isRealName(s));
}
