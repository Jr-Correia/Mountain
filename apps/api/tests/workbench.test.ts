import { describe, expect, it } from "bun:test";
import {
  composeWorkbench,
  listWorkbenchFields,
  searchWorkbenchMunicipios,
  workbenchMesh,
  workbenchThemes,
} from "../src/analysis/workbench";
import { getCountrySeries } from "../src/repo/series";

describe("workbench", () => {
  it("lista campos incluindo contratos", async () => {
    const f = await listWorkbenchFields({ q: "contratos" });
    expect(f.some((x) => x.id === "contracts:total_value")).toBe(true);
  });

  it("limita campos sem carregar o catálogo inteiro", async () => {
    const all = await listWorkbenchFields({ limit: 500 });
    const few = await listWorkbenchFields({ limit: 5 });
    expect(few.length).toBeLessThanOrEqual(7);
    if (all.length > 10) expect(few.length).toBeLessThan(all.length);
  });

  it("resolve campos por id", async () => {
    const f = await listWorkbenchFields({ ids: ["contracts:total_value", "contracts:n_contracts"] });
    expect(f).toHaveLength(2);
    expect(f.map((x) => x.id).sort()).toEqual(["contracts:n_contracts", "contracts:total_value"]);
  });

  it("temas via agregação (sem materializar todos os campos)", async () => {
    const themes = await workbenchThemes();
    expect(themes.length).toBeGreaterThan(0);
    expect(themes.some((t) => t.theme === "Contratos")).toBe(true);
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

  it("lista campos municipais com tema (DISTINCT + ORDER BY)", async () => {
    const munis = await searchWorkbenchMunicipios("Lisboa");
    if (munis.length === 0) return;
    const geocod = munis[0]!.geocod;
    const themes = await listWorkbenchFields({ geo: "muni", geocod, limit: 5 });
    expect(Array.isArray(themes)).toBe(true);
    const edu = themes.find((f) => f.group.toLowerCase().includes("educ"));
    if (edu) {
      const rows = await listWorkbenchFields({ geo: "muni", geocod, theme: edu.group, limit: 10 });
      expect(rows.length).toBeGreaterThan(0);
    }
  });

  it("resolve indicador INE com dimensões (sexo/NUTS)", async () => {
    const s = await getCountrySeries("ind:ine:0003987");
    if (!s) return;
    expect(s.points.length).toBeGreaterThan(0);
    expect(s.label).toContain("Portugal");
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
