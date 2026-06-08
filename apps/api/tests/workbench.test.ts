import { describe, expect, it } from "bun:test";
import {
  composeWorkbench,
  listWorkbenchFields,
  searchWorkbenchMunicipios,
  workbenchMesh,
} from "../src/analysis/workbench";

describe("workbench", () => {
  it("lista campos incluindo contratos", async () => {
    const f = await listWorkbenchFields({ q: "contratos" });
    expect(f.some((x) => x.id === "contracts:total_value")).toBe(true);
  });

  it("compõe duas séries alinhadas por ano (país)", async () => {
    const ind = (await listWorkbenchFields()).find((x) => x.id.startsWith("ind:"));
    const ids = ["contracts:total_value", ...(ind ? [ind.id] : [])];
    const r = await composeWorkbench(ids);
    expect(r.geo).toBe("pais");
    expect(r.series.length).toBeGreaterThan(0);
    expect(r.aligned.length).toBeGreaterThan(0);
    expect(r.aligned[0]).toHaveProperty("year");
  });

  it("pesquisa municípios por nome", async () => {
    const rows = await searchWorkbenchMunicipios("Lisboa");
    if (rows.length === 0) return;
    expect(rows[0]!.geocod).toMatch(/^\d{4}$/);
    expect(rows[0]!.municipio.toLowerCase()).toContain("lisboa");
  });

  it("compõe séries municipais quando há dados", async () => {
    const munis = await searchWorkbenchMunicipios("Lisboa");
    if (munis.length === 0) return;
    const geocod = munis[0]!.geocod;
    const r = await composeWorkbench(["contracts:total_value"], { geo: "muni", geocod });
    expect(r.geo).toBe("muni");
    expect(r.geocod).toBe(geocod);
    if (r.series.length > 0) expect(r.aligned.length).toBeGreaterThan(0);
  });

  it("malha de correlação entre pares", async () => {
    const ind = (await listWorkbenchFields()).find((x) => x.id.startsWith("ind:"));
    const ids = ["contracts:total_value", ...(ind ? [ind.id] : [])];
    if (ids.length < 2) return;
    const m = await workbenchMesh(ids);
    expect(m.nodes.length).toBe(2);
    expect(m.edges.length).toBe(1);
    expect(m.edges[0]).toHaveProperty("verdict");
  });
});
