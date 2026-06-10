import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import {
  composeWorkbench,
  listWorkbenchFields,
  searchWorkbenchMunicipios,
  workbenchMesh,
  workbenchSlices,
  workbenchThemes,
  type WorkbenchGeo,
} from "../analysis/workbench";

export const workbenchRoutes = new Hono();

workbenchRoutes.get("/themes", async (c) => {
  const { geo, geocod } = c.req.query();
  const key = `workbench:themes:${geo ?? "pais"}:${geocod ?? ""}`;
  return c.json(await cached(key, ANALYSIS_TTL, () => workbenchThemes({ geo: geo as WorkbenchGeo, geocod })));
});

workbenchRoutes.get("/slices", async (c) => {
  const { id, geo, geocod } = c.req.query();
  if (!id?.startsWith("ind:")) return c.json({ error: "id de indicador obrigatório (ind:…)" }, 400);
  try {
    const key = `workbench:slices:${geo ?? "pais"}:${geocod ?? ""}:${id}`;
    return c.json(await cached(key, ANALYSIS_TTL, () => workbenchSlices(id, { geo: geo as WorkbenchGeo, geocod })));
  } catch (e) {
    console.error("[workbench/slices]", e);
    return c.json({ error: e instanceof Error ? e.message : "erro a listar recortes" }, 500);
  }
});

workbenchRoutes.get("/municipios", async (c) => {
  const { q } = c.req.query();
  if (!q?.trim()) return c.json([]);
  const key = `workbench:muni:${q.trim().toLowerCase()}`;
  return c.json(await cached(key, ANALYSIS_TTL, () => searchWorkbenchMunicipios(q)));
});

workbenchRoutes.get("/fields", async (c) => {
  const { theme, q, geo, geocod, limit, offset, ids } = c.req.query();
  const idList = ids?.split(",").map((x) => x.trim()).filter(Boolean);
  const key = idList?.length
    ? `workbench:fields:ids:${idList.join(",")}`
    : `workbench:fields:${geo ?? "pais"}:${geocod ?? ""}:${theme ?? ""}:${q ?? ""}:${limit ?? ""}:${offset ?? ""}`;
  try {
    return c.json(await cached(key, ANALYSIS_TTL, () =>
      listWorkbenchFields({
        theme, q, geo: geo as WorkbenchGeo, geocod,
        limit: limit ? Number(limit) : undefined,
        offset: offset ? Number(offset) : undefined,
        ids: idList,
      })));
  } catch (e) {
    console.error("[workbench/fields]", e);
    return c.json({ error: e instanceof Error ? e.message : "erro a listar campos" }, 500);
  }
});

workbenchRoutes.post("/compose", async (c) => {
  const body = await c.req.json().catch(() => ({})) as {
    fields?: string[];
    geo?: WorkbenchGeo;
    geocod?: string;
  };
  const fields = Array.isArray(body.fields) ? body.fields.filter((x) => typeof x === "string") : [];
  if (fields.length === 0) return c.json({ error: "indica pelo menos um campo (fields[])" }, 400);
  if (fields.length > 8) return c.json({ error: "máximo 8 séries por painel" }, 400);
  if (body.geo === "muni" && !body.geocod?.trim()) {
    return c.json({ error: "geocod obrigatório quando geo=muni" }, 400);
  }
  try {
    const geo = body.geo ?? "pais";
    const geocod = body.geocod?.trim().padStart(4, "0") ?? "";
    const key = `workbench:compose:${geo}:${geocod}:${[...fields].sort().join(",")}`;
    return c.json(await cached(key, ANALYSIS_TTL, () =>
      composeWorkbench(fields, { geo: body.geo, geocod: body.geocod })));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "erro a compor" }, 400);
  }
});

workbenchRoutes.post("/mesh", async (c) => {
  const body = await c.req.json().catch(() => ({})) as {
    fields?: string[];
    geo?: WorkbenchGeo;
    geocod?: string;
  };
  const fields = Array.isArray(body.fields) ? body.fields.filter((x) => typeof x === "string") : [];
  if (fields.length < 2) return c.json({ error: "indica pelo menos dois campos para a malha" }, 400);
  if (fields.length > 8) return c.json({ error: "máximo 8 séries" }, 400);
  if (body.geo === "muni" && !body.geocod?.trim()) {
    return c.json({ error: "geocod obrigatório quando geo=muni" }, 400);
  }
  try {
    return c.json(await workbenchMesh(fields, { geo: body.geo, geocod: body.geocod }));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "erro na malha" }, 400);
  }
});
