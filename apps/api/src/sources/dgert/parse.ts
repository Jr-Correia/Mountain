/**
 * Parser PURO (sem IO de rede/disco) das "Entidades Formadoras Certificadas DGERT".
 *
 * Fonte: Balcão DGERT (Certifica) — portal Nuxt (masterlink.pt) cuja lista é
 *   servida por uma API BI "TableReport" em JSON. O conetor faz o fetch; este
 *   parser opera sobre o objeto JSON já desserializado de UMA página de
 *   resultados (report 9336, view 17219 — a vista "plana" com todos os campos
 *   numa só linha; é a mesma fonte do botão "Download da Pesquisa").
 *
 * Forma do JSON de entrada (BI TableReport):
 *   {
 *     header: [ { title, dataField }, ... ],   // dataField → coluna lógica
 *     totalRecords, totalPages,
 *     data: [ { linha, n0C100, n0C101, ... }, ... ]
 *   }
 *
 *   O dataField é um código posicional (n0C100, n0C101, …) cujo significado é
 *   dado pelo `title` na linha de cabeçalho. Por isso o parser NÃO assume os
 *   códigos — mapeia colunas por correspondência aproximada do TÍTULO (tolerante
 *   a reordenação/renomeação de colunas no backend).
 *
 * Mapeamento de títulos → campos:
 *   "NIPC"                                → nif (9 dígitos)
 *   "Denominação social"                  → name
 *   "Designação comercial"                → designacao (raw)
 *   "Áreas de educação e de formação"     → areas (códigos CNAEF, "090,146,…")
 *   "Morada"/"Localidade"/"Código Postal"/"Concelho"/"Distrito"/"Contactos" → raw
 *
 * Saída: CertifiedEntity[] — uma linha por entidade certificada.
 *        Liga-se a entities.nif / contracts.contractor_nif / eu_grants.beneficiary_nif.
 *
 * NOTA: a lista pública só contém entidades ATUALMENTE certificadas e não expõe
 *   estado nem data de certificação → status='certificada', certifiedSince=null.
 */

import type { CertifiedEntity } from "../../repo/certified-entities";

// ── tipos do JSON de entrada (parciais; tolerante a campos extra) ────────────

export interface BiHeaderCol {
  title?: string;
  dataField?: string;
}
export interface BiTableReport {
  header?: BiHeaderCol[];
  data?: Array<Record<string, unknown>>;
  totalRecords?: number;
  totalPages?: number;
}

export interface ParseDgertOptions {
  url: string; // URL de origem (portal de pesquisa)
}

// ── helpers (import-free) ─────────────────────────────────────────────────────

/** Remove acentos, baixa caixa, colapsa não-alfanuméricos — para comparar títulos. */
function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Limpa um valor de célula: tira HTML, espaços a mais, NBSP. */
function clean(v: unknown): string {
  if (v == null) return "";
  let s = String(v);
  // remove tags HTML (a coluna "Contactos" vem embrulhada em <p><span>…)
  s = s.replace(/<[^>]*>/g, " ");
  // entidades HTML mais comuns
  s = s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  // NBSP unicode + colapso de espaços
  return s.replace(/ /g, " ").replace(/\s+/g, " ").trim();
}

/** Normaliza um NIF/NIPC: exatamente 9 dígitos ou null. */
function normalizeNif(v: unknown): string | null {
  if (v == null) return null;
  const d = String(v).replace(/\D/g, "");
  return d.length === 9 ? d : null;
}

/**
 * Separa a lista de áreas CNAEF (ex.: " 090,146,213,341" ) num array de códigos.
 * Mantém o formato de 3 dígitos (zero à esquerda preservado). Dedupe + ordenação
 * estável para ids/diffs determinísticos.
 */
function parseAreas(v: unknown): string[] {
  const s = clean(v);
  if (!s) return [];
  const codes = s
    .split(/[,;\s]+/)
    .map((t) => t.trim())
    .filter((t) => /^\d{1,4}$/.test(t))
    // CNAEF tem 3 dígitos; mas alguns vêm sem zero à esquerda → padroniza a 3.
    .map((t) => (t.length < 3 ? t.padStart(3, "0") : t));
  return [...new Set(codes)].sort();
}

// ── mapeamento de colunas por título ──────────────────────────────────────────

interface ColMap {
  nif: string | null;
  name: string | null;
  designacao: string | null;
  areas: string | null;
  morada: string | null;
  localidade: string | null;
  codigoPostal: string | null;
  concelho: string | null;
  distrito: string | null;
  contactos: string | null;
}

/** Constrói o mapa título→dataField a partir do cabeçalho do report. */
export function mapColumns(header: BiHeaderCol[] | undefined): ColMap {
  const m: ColMap = {
    nif: null, name: null, designacao: null, areas: null, morada: null,
    localidade: null, codigoPostal: null, concelho: null, distrito: null,
    contactos: null,
  };
  if (!header) return m;
  for (const col of header) {
    const df = col.dataField;
    if (!df) continue;
    const t = norm(col.title ?? "");
    if (m.nif == null && (t === "nipc" || t === "nif" || t.includes("nipc"))) m.nif = df;
    else if (m.name == null && t.includes("denominacao")) m.name = df;
    else if (m.designacao == null && t.includes("designacao comercial")) m.designacao = df;
    else if (m.areas == null && t.includes("area") && t.includes("formacao")) m.areas = df;
    else if (m.morada == null && t === "morada") m.morada = df;
    else if (m.localidade == null && t === "localidade") m.localidade = df;
    else if (m.codigoPostal == null && t.includes("codigo postal")) m.codigoPostal = df;
    else if (m.concelho == null && t === "concelho") m.concelho = df;
    else if (m.distrito == null && t === "distrito") m.distrito = df;
    else if (m.contactos == null && t.includes("contacto")) m.contactos = df;
  }
  return m;
}

// ── parser principal ──────────────────────────────────────────────────────────

/**
 * Faz o parse de UMA página de resultados (objeto JSON já desserializado).
 * Tolerante: linhas sem NIPC nem nome são ignoradas; HTML em "Contactos" é
 * limpo; áreas são divididas em códigos.
 */
export function parseDgertPage(
  report: BiTableReport,
  opts: ParseDgertOptions,
): CertifiedEntity[] {
  if (!report || !Array.isArray(report.data) || report.data.length === 0) return [];
  const cols = mapColumns(report.header);

  // Sem coluna de NIPC nem de nome → não é a vista esperada.
  if (!cols.nif && !cols.name) return [];

  const out: CertifiedEntity[] = [];
  const get = (row: Record<string, unknown>, field: string | null): string =>
    field ? clean(row[field]) : "";

  for (const row of report.data) {
    if (!row || typeof row !== "object") continue;

    const nif = cols.nif ? normalizeNif(row[cols.nif]) : null;
    const name = get(row, cols.name) || null;
    const designacao = get(row, cols.designacao) || null;

    // linha sem qualquer identificador útil → ruído
    if (!nif && !name) continue;

    const areas = cols.areas ? parseAreas(row[cols.areas]) : [];

    // id estável: prefere o NIF (join key); fallback para o nº de linha do report.
    const linha = row["linha"];
    const id = nif
      ? `dgert:${nif}`
      : `dgert:row-${linha != null ? String(linha) : norm(name ?? "")}`;

    const raw: Record<string, unknown> = {
      source: "balcao.dgert.gov.pt/certifica",
      linha: linha ?? null,
      nipc: nif,
      denominacao_social: name,
      designacao_comercial: designacao,
      morada: get(row, cols.morada) || null,
      localidade: get(row, cols.localidade) || null,
      codigo_postal: get(row, cols.codigoPostal) || null,
      concelho: get(row, cols.concelho) || null,
      distrito: get(row, cols.distrito) || null,
      contactos: get(row, cols.contactos) || null,
      areas_cnaef: areas,
    };

    out.push({
      id,
      nif,
      name,
      certifier: "DGERT",
      areas: areas.length ? areas : null,
      // a lista pública só lista entidades atualmente certificadas
      status: "certificada",
      certifiedSince: null,
      url: opts.url,
      raw,
    });
  }

  // Dedupe por id dentro da página (defensivo; o report não deve repetir NIPC).
  const byId = new Map<string, CertifiedEntity>();
  for (const e of out) byId.set(e.id, e);
  return [...byId.values()];
}
