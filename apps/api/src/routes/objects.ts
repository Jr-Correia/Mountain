// API genérica de objetos (Foundry SP1) — 4 rotas servem TODOS os tipos da
// ontologia. Erros honestos (400 lista os válidos; 404 quando não existe);
// tudo cacheado por namespace geracional dentro dos resolvers.
import { Hono } from "hono";
import { getOntology } from "../ontology";
import { getOntologyReport } from "../ontology/report";
import { listObjects, getObject, listLinked } from "../ontology/resolve";
import type { Filter, FilterOp } from "../ontology/types";

export const ontologyRoute = new Hono();
export const objects = new Hono();

const FILTER_OPS = new Set<FilterOp>(["eq", "in", "gte", "lte", "like"]);

/** Extrai filtros `f.<prop>` (eq) e `f.<prop>.<op>` da querystring. */
function parseFilters(query: Record<string, string>): Filter[] {
  const out: Filter[] = [];
  for (const [k, v] of Object.entries(query)) {
    if (!k.startsWith("f.")) continue;
    const rest = k.slice(2);
    const dot = rest.lastIndexOf(".");
    const maybeOp = dot >= 0 ? rest.slice(dot + 1) : "";
    if (dot >= 0 && FILTER_OPS.has(maybeOp as FilterOp)) {
      out.push({ prop: rest.slice(0, dot), op: maybeOp as FilterOp, value: v });
    } else {
      out.push({ prop: rest, op: "eq", value: v });
    }
  }
  return out;
}

// O grafo de tipos+links — a UI desenha-se a partir disto.
ontologyRoute.get("/", (c) => {
  const o = getOntology();
  const report = getOntologyReport();
  return c.json({
    version: o.version(),
    boot: report ? { ok: report.ok, problems: report.problems } : null,
    types: o.listTypes().map((t) => ({
      id: t.id,
      label: t.label,
      labelPlural: t.labelPlural,
      icon: t.icon ?? null,
      titleProp: t.titleProp,
      subtitleProp: t.subtitleProp ?? null,
      defaultSort: t.defaultSort,
      grainLabel: t.grainLabel ?? null,
      coverage: t.coverage ?? null,
      observations: t.observations ?? null,
      approxRows: report?.counts[t.id] ?? null,
      props: t.props.map((p) => ({
        name: p.name, label: p.label, type: p.type, unit: p.unit ?? null,
        filter: p.filter ?? [], sortable: !!p.sortable,
      })),
      links: o.linksOf(t.id).map((l) => ({
        id: l.id,
        kind: l.kind,
        state: report?.states[l.id] ?? l.state ?? "ativo",
        direction: l.oneType === t.id ? "one→many" : "many→one",
        label: l.oneType === t.id ? l.labelFromOne : l.labelFromMany,
        otherType: l.oneType === t.id ? l.manyType : l.oneType,
        coverage: l.coverage ?? null,
      })),
    })),
  });
});

objects.get("/:type", async (c) => {
  const type = c.req.param("type");
  const q = c.req.query();
  try {
    const data = await listObjects(type, {
      filters: parseFilters(q),
      q: q.q || undefined,
      sort: q.sort || undefined,
      dir: q.dir === "asc" || q.dir === "desc" ? q.dir : undefined,
      cursor: q.cursor || undefined,
      limit: q.limit ? Number(q.limit) : undefined,
    });
    return c.json(data);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "erro a listar" }, 400);
  }
});

objects.get("/:type/:id", async (c) => {
  const { type, id } = c.req.param();
  try {
    const data = await getObject(type, id);
    if (!data) return c.json({ error: `${type} "${id}" não encontrado` }, 404);
    return c.json(data);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "erro a obter objeto" }, 400);
  }
});

objects.get("/:type/:id/links/:linkId", async (c) => {
  const { type, id, linkId } = c.req.param();
  const q = c.req.query();
  try {
    const data = await listLinked(type, id, linkId, {
      cursor: q.cursor || undefined,
      limit: q.limit ? Number(q.limit) : undefined,
      year: q.year ? Number(q.year) : undefined,
    });
    return c.json(data);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "erro a listar ligados" }, 400);
  }
});
