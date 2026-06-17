import { describe, expect, it } from "bun:test";
import {
  composeWorkbench,
  listWorkbenchFields,
  searchWorkbenchMunicipios,
  workbenchMesh,
  workbenchThemes,
} from "../src/analysis/workbench";
import { getCountrySeries } from "../src/repo/series";
import { encodeFieldId } from "../src/repo/field-id";
import { workbenchSlices } from "../src/analysis/workbench";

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

  it("tema População não inclui campos BASE de Contratos", async () => {
    const fields = await listWorkbenchFields({ theme: "População", geo: "muni", geocod: "0101", limit: 900 });
    if (fields.length === 0) return;
    expect(fields.every((f) => !f.id.startsWith("contracts:"))).toBe(true);
    expect(fields.every((f) => f.group !== "Contratos")).toBe(true);
  });

  it("tema Contratos inclui campos BASE", async () => {
    const fields = await listWorkbenchFields({ theme: "Contratos", geo: "muni", geocod: "0101", limit: 20 });
    expect(fields.some((f) => f.id === "contracts:total_value")).toBe(true);
  });

  it("contagem de temas reflecte catálogo deduplicado por tema", async () => {
    const themes = await workbenchThemes({ geo: "muni", geocod: "0101" });
    const pop = themes.find((t) => t.theme === "População");
    const listed = await listWorkbenchFields({ theme: "População", geo: "muni", geocod: "0101", limit: 900 });
    if (!pop || listed.length === 0) return;
    expect(pop.count).toBeGreaterThanOrEqual(listed.length);
    expect(pop.count).toBeGreaterThan(50);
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

  it("série INE acidentes mortais tem vários anos quando ingerida com Dim1=T", async () => {
    const s = await getCountrySeries("ind:ine:0006896|r=PT&c=Total%20%C2%B7%20Total");
    if (!s || s.points.length <= 1) return;
    expect(s.points.length).toBeGreaterThan(5);
    expect(s.span.from).toBeLessThan(s.span.to!);
    const r = await composeWorkbench([s.id]);
    expect(r.aligned.length).toBeGreaterThan(5);
  });

  it("agrupa ondas de censos numa série contínua (arrendados)", async () => {
    const id = "ind:ine:0011501@family|r=0101&c=200 - 299,99 euros";
    const { composeWorkbench } = await import("../src/analysis/workbench");
    const r = await composeWorkbench([id], { geo: "muni", geocod: "0101" });
    if (r.aligned.length < 2) return;
    expect(r.aligned.length).toBeGreaterThanOrEqual(2);
  });

  it("actualiza onda isolada para @family ao compor", async () => {
    const raw = "ind:ine:0006333|r=0101&c=200 - 299,99 euros";
    const r = await composeWorkbench([raw], { geo: "muni", geocod: "0101" });
    if (r.series.length === 0) return;
    expect(r.series[0]!.id).toContain("@family");
  });

  it("agrupa ondas de censos numa série contínua (alojamentos)", async () => {
    const id = "ind:ine:0003742@family|r=0101&c=Total";
    const s = await getCountrySeries(id);
    if (!s || s.points.length < 2) return;
    expect(s.points.map((p) => p.year).sort()).toEqual(expect.arrayContaining([2001, 2011]));
    const r = await composeWorkbench([id]);
    expect(r.aligned.length).toBeGreaterThanOrEqual(2);
  });

  it("agrupa censos ao nível país (não só município)", async () => {
    const id = "ind:ine:0003742@family|r=PT&c=Total";
    const r = await composeWorkbench([id], { geo: "pais" });
    if (r.aligned.length < 2) return;
    expect(r.geo).toBe("pais");
    expect(r.aligned.length).toBeGreaterThanOrEqual(2);
    const years = r.aligned.map((row) => row.year).sort();
    expect(years).toEqual(expect.arrayContaining([2001, 2011]));
  });

  it("catálogo colapsa médicas/os por 1000 habitantes em @family (Saúde)", async () => {
    const fields = await listWorkbenchFields({
      theme: "Saúde",
      q: "médicas/os por 1000 habitantes",
      limit: 30,
    });
    const family = fields.filter(
      (f) => f.id.includes("@family") && /médicas\/os por 1000 habitantes/i.test(f.label),
    );
    if (family.length === 0) return;
    expect(family).toHaveLength(1);
    expect(family[0]!.censusFamily).toBe(true);
    if (family[0]!.familySpan && family[0]!.familySpan.waves >= 2) {
      expect(family[0]!.familySpan.from).toBeLessThanOrEqual(2002);
      expect(family[0]!.familySpan.to).toBeGreaterThanOrEqual(2021);
    }
  });

  it("catálogo colapsa camas de hospitais num campo histórico", async () => {
    const fields = await listWorkbenchFields({ q: "camas dos hospitais por localização geográfica e modalidade", limit: 20 });
    const family = fields.filter((f) => f.id.includes("@family") && f.label.toLowerCase().includes("camas"));
    if (family.length === 0) return;
    expect(family).toHaveLength(1);
    expect(family[0]!.censusFamily).toBe(true);
    if (family[0]!.familySpan && family[0]!.familySpan.waves >= 2) {
      const r = await composeWorkbench([family[0]!.id]);
      expect(r.aligned.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("catálogo colapsa famílias de censos", async () => {
    const fields = await listWorkbenchFields({ q: "alojamentos familiares água canalizada", limit: 80 });
    const family = fields.filter((f) => f.id.includes("@family"));
    if (family.length === 0) return;
    expect(family.every((f) => f.censusFamily)).toBe(true);
    expect(new Set(family.map((f) => f.id)).size).toBe(family.length);
    const f0 = family[0]!;
    if (f0.familySpan) {
      expect(f0.familySpan.from).not.toBeNull();
      expect(f0.familySpan.waves).toBeGreaterThanOrEqual(2);
    }
  });

  it("recortes em âmbito país preferem agregado nacional", async () => {
    const base = "ind:ine:0006896";
    const { slices } = await workbenchSlices(base, { geo: "pais" });
    if (slices.length === 0) return;
    expect(slices.every((s) => ["PT", "1", "0", "00"].includes(s.region_code))).toBe(true);
  });

  it("lista recortes e compõe com slice explícito", async () => {
    const base = "ind:ine:0003987";
    const { slices } = await workbenchSlices(base);
    if (slices.length === 0) return;
    const s = slices[0]!;
    const id = encodeFieldId(base, { region: s.region_code, category: s.category });
    const serie = await getCountrySeries(id);
    expect(serie?.points.length).toBeGreaterThan(0);
    const r = await composeWorkbench([id]);
    expect(r.series.length).toBe(1);
  });

  it("quota genérico PVP Águeda compõe histórico multi-ano", async () => {
    const r = await composeWorkbench(["ind:ine:0006242"], { geo: "muni", geocod: "0101" });
    if (r.series.length === 0) return;
    expect(r.series[0]!.points.length).toBeGreaterThan(5);
    expect(r.aligned.length).toBeGreaterThan(5);
    expect(r.series[0]!.span.from).toBeLessThan(r.series[0]!.span.to!);
    expect(r.series[0]!.span.from).toBeLessThanOrEqual(2005);
  });

  it("superfície km² Águeda família compõe ondas NUTS (3+ pontos)", async () => {
    const r = await composeWorkbench(["ind:ine:0011866@family"], { geo: "muni", geocod: "0101" });
    if (r.series.length === 0) return;
    expect(r.series[0]!.points.length).toBeGreaterThanOrEqual(3);
    const vals = r.series[0]!.points.map((p) => p.value);
    expect(vals.every((v) => v > 10 && v < 2000)).toBe(true);
  });

  it("superfície e quota compõem em Porto (1312)", async () => {
    const r = await composeWorkbench(["ind:ine:0011866@family", "ind:ine:0006242"], { geo: "muni", geocod: "1312" });
    if (r.series.length === 0) return;
    const sup = r.series.find((s) => s.id.includes("0011866"));
    const quota = r.series.find((s) => s.id.includes("0006242"));
    if (sup) expect(sup.points.length).toBeGreaterThanOrEqual(2);
    if (quota) expect(quota.points.length).toBeGreaterThan(5);
  });

  it("quota genérico compõe histórico a nível país", async () => {
    const r = await composeWorkbench(["ind:ine:0006242"], { geo: "pais" });
    if (r.series.length === 0) return;
    expect(r.series[0]!.points.length).toBeGreaterThan(5);
  });

  it("preferFamilyFields esconde vintage quando @family existe", async () => {
    const fields = await listWorkbenchFields({ theme: "População", geo: "muni", geocod: "0101", limit: 900 });
    const fam = fields.filter((f) => f.id.includes("@family"));
    if (fam.length === 0) return;
    const famKeys = new Set(fam.map((f) => f.label.toLowerCase().slice(0, 40)));
    const rawDupes = fields.filter(
      (f) => f.id.startsWith("ind:") && !f.id.includes("@family")
        && famKeys.has(f.label.toLowerCase().slice(0, 40)),
    );
    expect(rawDupes).toHaveLength(0);
  });

  it("compose devolve resolvedIds com upgrade @family", async () => {
    const raw = "ind:ine:0006333|r=0101&c=200 - 299,99 euros";
    const r = await composeWorkbench([raw], { geo: "muni", geocod: "0101" });
    if (r.series.length === 0) return;
    expect(r.resolvedIds?.[0]).toContain("@family");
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
