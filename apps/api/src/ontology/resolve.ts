// Resolvers da ontologia (Foundry SP1): listObjects / getObject / listLinked.
//
// Regras de segurança e performance (arquitetura §5/§6):
//  - Identificadores (tabelas/colunas/operadores) vêm SÓ das defs declaradas —
//    o request escolhe entre allowlists; valores entram SEMPRE por $n (bind).
//  - Counts nunca live: pré-computados (coluna do lado one) ou matview.
//  - Paginação keyset (cursor [sortVal, pk]), NULLS LAST nos dois sentidos.
//  - Datas com to_char no SQL (postgres.js devolve date como objeto Date — lição).
//  - Numéricos com ::float8 (numeric vem como string — lição).
//  - Tudo em runReadOnly (READ ONLY + statement_timeout + EXPLAIN-gate) sobre o
//    pool dedicado, com teto de custo interativo OBJ_MAX_PLAN_COST.
import { getOntology } from "./index";
import { sqlObjects } from "./db";
import { runReadOnly } from "../ask/sql/execute";
import { cachedNs } from "../cache";
import { getOntologyReport } from "./report";
import type { Filter, LinkTypeDef, ObjectTypeDef, PropDef } from "./types";

export const OBJ_TTL = 600; // 10 min — listagens mudam com ingestões (nsInvalidate) e expiram cedo
export const OBJ_MAX_PLAN_COST = Number(process.env.OBJ_MAX_PLAN_COST ?? 1_500_000);
const LIMIT_DEFAULT = 25;
const LIMIT_MAX = 100;
const IN_CAP = 200;

// ── builder: fragmentos com '?' renumerados para $n ─────────────────────────
class Q {
  text = "";
  params: unknown[] = [];
  push(frag: string, ...vals: unknown[]): this {
    let i = 0;
    this.text += frag.replace(/\?/g, () => {
      this.params.push(vals[i++]);
      return `$${this.params.length}`;
    });
    if (i !== vals.length) throw new Error(`builder: ${vals.length} params para ${i} placeholders`);
    return this;
  }
}

export interface ObjectItem {
  type: string;
  id: string;
  title: string;
  subtitle: string | null;
  props: Record<string, unknown>;
}
export interface ListResult {
  items: ObjectItem[];
  nextCursor?: string;
}
export interface ListOpts {
  filters?: Filter[];
  q?: string;
  sort?: string;
  dir?: "asc" | "desc";
  cursor?: string;
  limit?: number;
}

function typeOrThrow(typeId: string): ObjectTypeDef {
  const t = getOntology().getType(typeId);
  if (!t) {
    const valid = getOntology().listTypes().map((x) => x.id).join(", ");
    throw new Error(`tipo desconhecido: "${typeId}" (válidos: ${valid})`);
  }
  return t;
}

function castFor(p: PropDef): string {
  return p.type === "number" ? "::numeric" : p.type === "date" ? "::date" : "::text";
}

/** SELECT das props declaradas (datas via to_char; numéricos via ::float8). */
function selectCols(t: ObjectTypeDef, opts: { includeJson: boolean }): string {
  const cols = t.props
    .filter((p) => opts.includeJson || p.type !== "json")
    .map((p) => {
      if (p.type === "date") return `to_char(${p.col}, 'YYYY-MM-DD') AS "${p.name}"`;
      if (p.type === "number") return `${p.col}::float8 AS "${p.name}"`;
      return `${p.col} AS "${p.name}"`;
    });
  return [...cols, `${t.pk}::text AS "__pk"`].join(", ");
}

function mapRow(t: ObjectTypeDef, row: Record<string, unknown>): ObjectItem {
  const props: Record<string, unknown> = { ...row };
  const id = String(props["__pk"]);
  delete props["__pk"];
  // jsonb vem como string (lição) → parse defensivo
  for (const p of t.props) {
    if (p.type === "json" && typeof props[p.name] === "string") {
      try { props[p.name] = JSON.parse(props[p.name] as string); } catch { /* deixa cru */ }
    }
  }
  const title = props[t.titleProp] != null ? String(props[t.titleProp]) : id;
  const subtitle = t.subtitleProp && props[t.subtitleProp] != null ? String(props[t.subtitleProp]) : null;
  return { type: t.id, id, title, subtitle, props };
}

function applyFilters(qb: Q, t: ObjectTypeDef, filters: Filter[]): void {
  for (const f of filters) {
    const p = t.props.find((pp) => pp.name === f.prop);
    if (!p || !p.filter?.length) {
      const filterable = t.props.filter((pp) => pp.filter?.length).map((pp) => pp.name).join(", ");
      throw new Error(`prop "${f.prop}" não é filtrável em ${t.id} (filtráveis: ${filterable || "nenhuma"})`);
    }
    if (!p.filter.includes(f.op)) {
      throw new Error(`operador "${f.op}" não permitido em ${t.id}.${f.prop} (permitidos: ${p.filter.join(", ")})`);
    }
    const cast = castFor(p);
    switch (f.op) {
      case "eq":
        qb.push(` AND ${p.col} = ?${cast}`, f.value);
        break;
      case "in": {
        const vals = f.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, IN_CAP);
        if (vals.length === 0) throw new Error(`filtro in vazio em ${t.id}.${f.prop}`);
        const holes = vals.map(() => `?${cast}`).join(", ");
        qb.push(` AND ${p.col} IN (${holes})`, ...vals);
        break;
      }
      case "gte":
        qb.push(` AND ${p.col} >= ?${cast}`, f.value);
        break;
      case "lte":
        qb.push(` AND ${p.col} <= ?${cast}`, f.value);
        break;
      case "like": {
        // wildcards do utilizador ficam LITERAIS (escapados); o servidor embrulha %…%
        const esc = f.value.replace(/([\\%_])/g, "\\$1");
        qb.push(` AND ${p.col} ILIKE ?`, `%${esc}%`);
        break;
      }
    }
  }
}

interface SortSpec { p: PropDef; dir: "asc" | "desc" }

function sortSpec(t: ObjectTypeDef, opts: ListOpts): SortSpec {
  const name = opts.sort ?? t.defaultSort.prop;
  const p = t.props.find((pp) => pp.name === name);
  if (!p || (!p.sortable && name !== t.defaultSort.prop)) {
    const sortable = t.props.filter((pp) => pp.sortable).map((pp) => pp.name).join(", ");
    throw new Error(`sort "${name}" não permitido em ${t.id} (ordenáveis: ${sortable || t.defaultSort.prop})`);
  }
  return { p, dir: opts.dir ?? t.defaultSort.dir };
}

function decodeCursor(c: string): [unknown, string] {
  try {
    const arr = JSON.parse(Buffer.from(c, "base64url").toString("utf8"));
    if (!Array.isArray(arr) || arr.length !== 2) throw new Error();
    return [arr[0], String(arr[1])];
  } catch {
    throw new Error("cursor inválido");
  }
}
function encodeCursor(sortVal: unknown, pk: string): string {
  return Buffer.from(JSON.stringify([sortVal ?? null, pk])).toString("base64url");
}

function applyBaseWhere(qb: Q, t: ObjectTypeDef): void {
  if (t.tableWhere) qb.push(` AND (${t.tableWhere})`);
}

/** Núcleo partilhado por listObjects/listLinked: WHERE base + keyset + ORDER + LIMIT. */
async function runList(
  t: ObjectTypeDef,
  build: (qb: Q) => void,
  opts: ListOpts,
): Promise<ListResult> {
  const limit = Math.min(Math.max(opts.limit ?? LIMIT_DEFAULT, 1), LIMIT_MAX);
  const { p: sortP, dir } = sortSpec(t, opts);
  const qb = new Q();
  qb.push(`SELECT ${selectCols(t, { includeJson: false })} FROM ${t.table} WHERE TRUE`);
  applyBaseWhere(qb, t);
  build(qb);

  if (opts.cursor) {
    const [sv, spk] = decodeCursor(opts.cursor);
    const cmp = dir === "desc" ? "<" : ">";
    const cast = castFor(sortP);
    if (sv !== null) {
      qb.push(
        ` AND (${sortP.col} ${cmp} ?${cast} OR (${sortP.col} = ?${cast} AND ${t.pk} > ?) OR ${sortP.col} IS NULL)`,
        sv, sv, spk,
      );
    } else {
      qb.push(` AND (${sortP.col} IS NULL AND ${t.pk} > ?)`, spk);
    }
  }

  qb.push(` ORDER BY ${sortP.col} ${dir.toUpperCase()} NULLS LAST, ${t.pk} ASC LIMIT ${limit + 1}`);

  const rows = await runReadOnly(sqlObjects, qb.text, qb.params, { maxCost: OBJ_MAX_PLAN_COST });
  const page = rows.slice(0, limit).map((r) => mapRow(t, r));
  let nextCursor: string | undefined;
  if (rows.length > limit && page.length > 0) {
    const last = page[page.length - 1]!;
    nextCursor = encodeCursor(last.props[sortP.name] ?? null, last.id);
  }
  return { items: page, nextCursor };
}

/** Stringify estável e RECURSIVO (chaves ordenadas a todos os níveis).
 *  Nota: um replacer-array no JSON.stringify filtraria as chaves dos objetos
 *  aninhados (filtros virariam {}) — filtros diferentes colidiriam na mesma
 *  chave de cache. Apanhado por teste; não repetir. */
function stableStringify(v: unknown): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(",")}]`;
  const keys = Object.keys(v as object).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify((v as any)[k])}`).join(",")}}`;
}

/** Chave de cache canónica (hash estável de opts + versão da ontologia). */
function cacheKey(parts: unknown): string {
  return `${getOntology().version()}:${Bun.hash(stableStringify(parts)).toString(36)}`;
}

// ── API pública ──────────────────────────────────────────────────────────────

export async function listObjects(typeId: string, opts: ListOpts): Promise<ListResult> {
  const t = typeOrThrow(typeId);
  // valida filtros/sort ANTES da cache (erros não devem ficar cacheados)
  const probe = new Q();
  applyFilters(probe, t, opts.filters ?? []);
  sortSpec(t, opts);

  const key = cacheKey({ k: "list", t: typeId, f: opts.filters ?? [], q: opts.q ?? "", s: opts.sort ?? "", d: opts.dir ?? "", c: opts.cursor ?? "", l: opts.limit ?? 0 });
  return cachedNs("obj", key, OBJ_TTL, () =>
    runList(t, (qb) => {
      applyFilters(qb, t, opts.filters ?? []);
      if (opts.q?.trim() && t.search) {
        const clause = t.search(opts.q.trim());
        qb.push(` AND (${clause.where})`, ...clause.params);
      }
    }, opts),
  );
}

export interface LinkSection {
  id: string;
  kind: LinkTypeDef["kind"];
  state: "ativo" | "experimental" | "bloqueado";
  label: string;
  direction: "one→many" | "many→one";
  coverage: string | null;
  count: number | null;
  buckets: { year: number; n: number }[] | null;
  preview: { type: string; id: string; title: string; subtitle: string | null }[] | null;
}
export interface ObjectDetail {
  object: ObjectItem & { propsMeta: { name: string; label: string; type: PropDef["type"]; unit?: string }[] };
  links: LinkSection[];
}

function linkState(l: LinkTypeDef): LinkSection["state"] {
  return getOntologyReport()?.states[l.id] ?? l.state ?? "ativo";
}

function propKey(object: ObjectItem, propName: string): unknown {
  if (propName === "id") return object.id;
  return object.props[propName];
}

async function mvCount(sqlText: string, params: unknown[]): Promise<number> {
  const r = await runReadOnly(sqlObjects, sqlText, params, { maxCost: OBJ_MAX_PLAN_COST });
  return r.length ? Number(Object.values(r[0]!)[0] ?? 0) : 0;
}

/** Preview toOne para links derivado/provável (many→one). */
async function derivedOnePreview(
  l: LinkTypeDef,
  manyType: ObjectTypeDef,
  object: ObjectItem,
): Promise<LinkSection["preview"]> {
  if (l.id === "mandato-em" || l.id === "ocorreu-em") {
    const muniText = propKey(object, l.manyCol === "municipality" ? "municipality" : l.manyCol);
    if (muniText == null || muniText === "") return null;
    const one = typeOrThrow(l.oneType);
    const qb = new Q();
    qb.push(
      `SELECT ${selectCols(one, { includeJson: false })} FROM ${one.table} WHERE lower(municipio) = lower(?) LIMIT 1`,
      String(muniText),
    );
    const rows = await runReadOnly(sqlObjects, qb.text, qb.params, { maxCost: OBJ_MAX_PLAN_COST });
    if (rows.length === 0) return null;
    const it = mapRow(one, rows[0]!);
    return [{ type: it.type, id: it.id, title: it.title, subtitle: it.subtitle }];
  }
  if (l.id === "sancao-provavel") {
    const one = typeOrThrow(l.oneType);
    const qb = new Q();
    qb.push(
      `SELECT ${selectCols(one, { includeJson: false })} FROM ${one.table}
       WHERE id = (SELECT entity_id FROM mv_lead_sanction WHERE sanction_id = ? ORDER BY sim DESC NULLS LAST LIMIT 1)`,
      object.id,
    );
    const rows = await runReadOnly(sqlObjects, qb.text, qb.params, { maxCost: OBJ_MAX_PLAN_COST });
    if (rows.length === 0) return null;
    const it = mapRow(one, rows[0]!);
    return [{ type: it.type, id: it.id, title: it.title, subtitle: it.subtitle }];
  }
  return null;
}

/** listLinked para links SP2 (derivado/provável) — junções por MV, lower() ou region_code_dim. */
async function listLinkedDerived(
  t: ObjectTypeDef,
  l: LinkTypeDef,
  id: string,
  opts: LinkedOpts,
): Promise<ListResult> {
  if (l.id === "sancao-provavel") {
    if (l.oneType === t.id) {
      const many = typeOrThrow(l.manyType);
      return runList(many, (qb) => {
        qb.push(` AND id IN (SELECT sanction_id FROM mv_lead_sanction WHERE entity_id = ?)`, id);
      }, opts);
    }
    const one = typeOrThrow(l.oneType);
    return runList(one, (qb) => {
      qb.push(` AND id IN (SELECT entity_id FROM mv_lead_sanction WHERE sanction_id = ?)`, id);
    }, opts);
  }

  if (l.id === "mandato-em" || l.id === "ocorreu-em") {
    if (l.oneType === t.id) {
      const muni = typeOrThrow("municipio");
      const kq = new Q();
      kq.push(`SELECT municipio::text AS m FROM ${muni.table} WHERE ${muni.pk} = ? LIMIT 1`, id);
      const krows = await runReadOnly(sqlObjects, kq.text, kq.params, { maxCost: OBJ_MAX_PLAN_COST });
      const muniName = krows[0]?.m;
      if (muniName == null || muniName === "") return { items: [] };
      const many = typeOrThrow(l.manyType);
      return runList(many, (qb) => {
        qb.push(` AND lower(${l.manyCol}) = lower(?)`, String(muniName));
      }, opts);
    }
    const kq = new Q();
    kq.push(`SELECT ${l.manyCol}::text AS m FROM ${t.table} WHERE ${t.pk} = ? LIMIT 1`, id);
    const krows = await runReadOnly(sqlObjects, kq.text, kq.params, { maxCost: OBJ_MAX_PLAN_COST });
    const muniName = krows[0]?.m;
    if (muniName == null || muniName === "") return { items: [] };
    const one = typeOrThrow(l.oneType);
    return runList(one, (qb) => {
      qb.push(` AND lower(municipio) = lower(?)`, String(muniName));
    }, opts);
  }

  if (l.id === "tem-indicador") {
    if (l.oneType === t.id) {
      const many = typeOrThrow(l.manyType);
      return runList(many, (qb) => {
        qb.push(
          ` AND EXISTS (
            SELECT 1 FROM indicator_values iv
            WHERE iv.indicator_id = ${many.table}.id
              AND iv.region_code IN (
                SELECT r.region_code FROM region_code_dim r
                WHERE r.region_norm = (SELECT lower(municipio) FROM muni_crosswalk WHERE geocod = ?)
                UNION ALL SELECT ?
              )
            LIMIT 1
          )`,
          id,
          id,
        );
      }, opts);
    }
    const one = typeOrThrow(l.oneType);
    return runList(one, (qb) => {
      qb.push(
        ` AND EXISTS (
          SELECT 1 FROM indicator_values iv
          WHERE iv.indicator_id = ?
            AND iv.region_code IN (
              SELECT r.region_code FROM region_code_dim r
              WHERE r.region_norm = lower(${one.table}.municipio)
              UNION ALL SELECT ${one.table}.geocod
            )
          LIMIT 1
        )`,
        id,
      );
    }, opts);
  }

  throw new Error(`resolver derivado não implementado: ${l.id}`);
}

/** Resumo toOne (preview): lookup do lado one pela chave de junção. */
async function onePreview(l: LinkTypeDef, keyValue: unknown): Promise<LinkSection["preview"]> {
  if (keyValue == null || keyValue === "") return null;
  const one = typeOrThrow(l.oneType);
  const keyCol = one.props.find((p) => p.name === l.oneKeyProp)!.col;
  const qb = new Q();
  qb.push(
    `SELECT ${selectCols(one, { includeJson: false })} FROM ${one.table} WHERE ${keyCol} = ? LIMIT 1`,
    String(keyValue),
  );
  const rows = await runReadOnly(sqlObjects, qb.text, qb.params, { maxCost: OBJ_MAX_PLAN_COST });
  if (rows.length === 0) return null;
  const it = mapRow(one, rows[0]!);
  return [{ type: it.type, id: it.id, title: it.title, subtitle: it.subtitle }];
}

export async function getObject(typeId: string, id: string): Promise<ObjectDetail | null> {
  const t = typeOrThrow(typeId);
  const key = cacheKey({ k: "obj", t: typeId, id });
  return cachedNs("obj", key, OBJ_TTL, async () => {
    const qb = new Q();
    qb.push(`SELECT ${selectCols(t, { includeJson: true })} FROM ${t.table} WHERE ${t.pk} = ?`, id);
    applyBaseWhere(qb, t);
    qb.push(" LIMIT 1");
    const rows = await runReadOnly(sqlObjects, qb.text, qb.params, { maxCost: OBJ_MAX_PLAN_COST });
    if (rows.length === 0) return null;
    const object = mapRow(t, rows[0]!);

    const links: LinkSection[] = [];
    for (const l of getOntology().linksOf(t.id)) {
      const base = { id: l.id, kind: l.kind, state: linkState(l), coverage: l.coverage ?? null };
      if (l.oneType === t.id) {
        // one→many: count por estratégia declarada (nunca count(*) live) + buckets
        const keyValue = propKey(object, l.oneKeyProp);
        let count: number | null = null;
        if (l.count.kind === "precomputed") {
          // a coluna pré-computada tem de estar declarada como prop do lado one
          const viaProp = t.props.find((pp) => pp.col === (l.count as { col: string }).col);
          count = viaProp && object.props[viaProp.name] != null ? Number(object.props[viaProp.name]) : 0;
        } else if (l.count.kind === "mv") {
          if (keyValue == null || keyValue === "") count = 0;
          else count = await mvCount(l.count.sql, [String(keyValue)]);
        }
        let buckets: LinkSection["buckets"] = null;
        if (l.buckets && keyValue != null && keyValue !== "") {
          const r = await runReadOnly(sqlObjects, l.buckets.sql, [String(keyValue)], { maxCost: OBJ_MAX_PLAN_COST });
          buckets = r.map((b) => ({ year: Number(b.year), n: Number(b.n) }));
        }
        links.push({ ...base, label: l.labelFromOne, direction: "one→many", count, buckets, preview: null });
      } else {
        // many→one: preview do objeto do lado one (toOne) + reverseCount opcional
        const fkProp = t.props.find((pp) => pp.col === l.manyCol);
        const keyValue = fkProp ? object.props[fkProp.name] : (l.manyCol === "id" ? object.id : null);
        let count: number | null = null;
        if (l.reverseCount?.kind === "mv") {
          const kv = keyValue ?? object.id;
          if (kv == null || kv === "") count = 0;
          else count = await mvCount(l.reverseCount.sql, [String(kv)]);
        }
        const preview = (await derivedOnePreview(l, t, object)) ?? (await onePreview(l, keyValue));
        links.push({ ...base, label: l.labelFromMany, direction: "many→one", count, buckets: null, preview });
      }
    }

    return {
      object: {
        ...object,
        propsMeta: t.props.map((p) => ({ name: p.name, label: p.label, type: p.type, unit: p.unit })),
      },
      links,
    };
  });
}

export interface LinkedOpts {
  cursor?: string;
  limit?: number;
  year?: number;
}

export async function listLinked(
  typeId: string,
  id: string,
  linkId: string,
  opts: LinkedOpts,
): Promise<ListResult> {
  const t = typeOrThrow(typeId);
  const l = getOntology().getLink(linkId);
  if (!l || (l.oneType !== t.id && l.manyType !== t.id)) {
    const valid = getOntology().linksOf(t.id).map((x) => x.id).join(", ");
    throw new Error(`link "${linkId}" não pertence a ${t.id} (válidos: ${valid})`);
  }

  const key = cacheKey({ k: "linked", t: typeId, id, l: linkId, c: opts.cursor ?? "", li: opts.limit ?? 0, y: opts.year ?? 0 });
  return cachedNs("obj", key, OBJ_TTL, async () => {
    if (l.kind !== "exato") {
      return listLinkedDerived(t, l, id, opts);
    }

    if (l.manyType === t.id) {
      // many→one: devolve o one como item único
      const detail = await getObject(typeId, id);
      if (!detail) return { items: [] };
      const fkProp = t.props.find((pp) => pp.col === l.manyCol);
      const keyValue = fkProp ? detail.object.props[fkProp.name] : null;
      const preview = await onePreview(l, keyValue);
      if (!preview) return { items: [] };
      const one = typeOrThrow(l.oneType);
      const full = await getObject(one.id, preview[0]!.id);
      return { items: full ? [{ ...full.object }] : [] };
    }

    // one→many: chave do one + lista paginada do many
    const one = t;
    const keyCol = one.props.find((p) => p.name === l.oneKeyProp)!.col;
    const kq = new Q();
    kq.push(`SELECT ${keyCol}::text AS k FROM ${one.table} WHERE ${one.pk} = ? LIMIT 1`, id);
    const krows = await runReadOnly(sqlObjects, kq.text, kq.params, { maxCost: OBJ_MAX_PLAN_COST });
    const keyValue = krows[0]?.k;
    if (keyValue == null || keyValue === "") return { items: [] };

    const many = typeOrThrow(l.manyType);
    return runList(many, (qb) => {
      qb.push(` AND ${l.manyCol} = ?`, String(keyValue));
      if (l.manyExtraWhere) qb.push(` AND ${l.manyExtraWhere}`);
      if (opts.year != null && many.props.some((p) => p.col === "publication_date")) {
        qb.push(` AND EXTRACT(YEAR FROM publication_date) = ?::int`, opts.year);
      }
    }, { cursor: opts.cursor, limit: opts.limit });
  });
}
