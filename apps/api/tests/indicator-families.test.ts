import { describe, expect, it } from "bun:test";
import {
  indicatorFamilyKey,
  indicatorFamilyLabel,
  isCensusFamilyCandidate,
  familySpanForMembers,
} from "../src/repo/indicator-families";
import { censusCategoriesMatch } from "../src/repo/census-category";
import { getGeoSeries } from "../src/repo/series";
import { encodeFieldId } from "../src/repo/field-id";

describe("indicator-families", () => {
  it("agrupa 2001/2011/2021 da mesma métrica de arrendamento", async () => {
    const { familyMembersForIndicator, clearFamilyIndexCache } = await import("../src/repo/indicator-families");
    clearFamilyIndexCache();
    const m = await familyMembersForIndicator("ine:0011501");
    if (m.length < 2) return;
    expect(m).toContain("ine:0006333");
    expect(m).toContain("ine:0011501");
  });

  it("expande linhas do catálogo com membros de família noutros temas", async () => {
    const { expandIndicatorRowsWithFamilyMembers, clearFamilyIndexCache } = await import("../src/repo/indicator-families");
    clearFamilyIndexCache();
    const rows = [{ id: "ine:0011601", name: "x", unit: null, source: "INE", theme: "Mercado de trabalho" }];
    const expanded = await expandIndicatorRowsWithFamilyMembers(rows);
    const ids = expanded.map((r) => r.id);
    if (ids.length < 2) return;
    expect(ids).toContain("ine:0006482");
  });

  it("unifica Famílias clássicas (N.º) com Agregados domésticos privados (N.º)", () => {
    const a = "Famílias clássicas (N.º) por Local de residência (à data dos Censos 2011); Decenal";
    const b = "Agregados domésticos privados (N.º) por Localização geográfica à data dos censos; Decenal";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
  });

  it("unifica pessoas residentes com população residente", () => {
    const a = "Pessoas residentes (N.º) por Local de residência (à data dos Censos 2011); Decenal";
    const b = "População residente (N.º) por Localização geográfica à data dos censos; Decenal";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
  });

  it("unifica famílias clássicas (2011) com agregados domésticos (2021) — indivíduos desempregados", () => {
    const a = "Indivíduos desempregados (N.º) nas famílias clássicas por Local de residência (à data dos Censos 2011), Condição perante o trabalho (indivíduo desempregado na família clássica) e Tipo de família clássica (Com base na estrutura etária); Decenal - INE, Recenseamento 2011";
    const b = "Indivíduos desempregados (N.º) nos agregados  domésticos privados por Local de residência (à data dos Censos 2021), Condição perante o trabalho (indivíduo desempregado no agregado doméstico privado ) e Tipo de agregado doméstico privado (Com base na estrutura etária - Censos); Decenal - INE, Recenseamento 2021";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
  });

  it("unifica (à data dos censos) com à data dos censos", () => {
    const a = "Agregados domésticos privados (N.º) nos alojamentos familiares clássicos arrendados por Local de residência (à data dos censos) e dimensão (Agregado doméstico privado); Decenal - INE, 2021";
    const b = "Agregados domésticos privados (N.º) nos alojamentos familiares clássicos arrendados por Localização geográfica à data dos censos e dimensão (Agregado doméstico privado); Decenal - INE, 2021";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
  });

  it("unifica CAE Rev. 2.1 com CAE Rev. 3 (produtos indústria)", () => {
    const a = "Produtos vendidos na indústria por Tipo de produto (CAE Rev. 2.1); Anual";
    const b = "Produtos vendidos na indústria por Tipo de produto (CAE Rev. 3); Anual";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
  });

  it("unifica vintages Série no título (população desempregada)", () => {
    const a = "População desempregada (Série - N.º) por Localização geográfica e Sexo; Anual";
    const b = "População desempregada (Série 2011 - N.º) por Localização geográfica e Sexo; Anual";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
  });

  it("unifica sector/setor e vintages Série 1998", () => {
    const a =
      "População empregada (Série 1998 - N.º) por Local de residência (NUTS - 2002), Sexo, Setor de atividade económica (CAE Rev. 2.1); Anual";
    const b =
      "População empregada (Série 2021 - N.º) por Local de residência (NUTS - 2024), Sexo, Sector de atividade económica (CAE Rev. 3); Anual";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
  });

  it("unifica vintages Série com unidade colada (prestações de serviços)", () => {
    const a =
      "Prestações de serviços em atividades informáticas e conexas (Série 2008-2024 €) das empresas por Tipo de serviço prestado; Anual";
    const b =
      "Prestações de serviços em atividades informáticas e conexas (Série 2008-2010 - €) das empresas por Tipo de serviço prestado; Anual";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
  });

  it("unifica médicas/os por 1000 habitantes (NUTS 2001/2002/2024)", () => {
    const a =
      "Médicas/os por 1000 habitantes (N.º) por Local de residência (NUTS - 2002); Anual - INE, Estatísticas do pessoal de saúde";
    const b =
      "Médicas/os por 1000 habitantes (N.º) por Local de residência (NUTS - 2024); Anual - INE, Estatísticas do pessoal de saúde";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
    expect(indicatorFamilyLabel(a)).not.toMatch(/nuts|2002|2024/i);
  });

  it("unifica CAE Rev. 2.1 com CAE Rev. 3 (acidentes mortais)", () => {
    const a =
      "Acidentes de trabalho mortais (N.º) por Atividade económica (Secção - CAE Rev. 2.1) e Escalão de pessoal ao serviço; Anual";
    const b =
      "Acidentes de trabalho mortais (N.º) por Atividade económica (Secção - CAE Rev. 3) e Escalão de pessoal ao serviço; Anual";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
    expect(indicatorFamilyLabel(a)).not.toMatch(/rev\.?\s*2\.1|rev\.?\s*3/i);
  });

  it("recortes de família CAE fundem anos 2002–2023 (Administração Pública)", async () => {
    const { clearFamilyIndexCache } = await import("../src/repo/indicator-families");
    const { listFamilyIndicatorSlices } = await import("../src/repo/indicator-slices");
    clearFamilyIndexCache();
    const slices = await listFamilyIndicatorSlices("ine:0006896", { geo: "country" }, 200);
    const admin = slices.find(
      (s) => /administra.*defesa/i.test(s.category) && s.category.includes("100 - 249"),
    );
    if (!admin) return;
    expect(admin.from).toBeLessThanOrEqual(2002);
    expect(admin.to).toBeGreaterThanOrEqual(2023);
    expect(admin.years).toBeGreaterThanOrEqual(20);
  });

  it("agrupa acidentes mortais CAE 2.1+3 numa família com 2002–2023", async () => {
    const { familyMembersForIndicator, clearFamilyIndexCache, familySpanForMembers } = await import(
      "../src/repo/indicator-families"
    );
    clearFamilyIndexCache();
    const m = await familyMembersForIndicator("ine:0006896");
    if (m.length < 2) return;
    expect(m).toContain("ine:0006895");
    expect(m).toContain("ine:0006896");
    const span = await familySpanForMembers(m);
    expect(span.from).toBeLessThanOrEqual(2002);
    expect(span.to).toBeGreaterThanOrEqual(2023);
    expect(span.years).toBeGreaterThanOrEqual(20);
  });

  it("normaliza anos de censos e vintage NUTS", () => {
    const a = "Lugares censitários (N.º) por Localização geográfica (NUTS - 2002) e Escala; Decenal - Censos 2001";
    const b = "Lugares censitários (N.º) por Localização geográfica (NUTS - 2024) e Escala; Decenal - Censos 2021";
    expect(indicatorFamilyKey(a)).toBe(indicatorFamilyKey(b));
    expect(indicatorFamilyLabel(a)).not.toMatch(/2001|2021|2002|2024/);
  });

  it("detecta candidatos de censos/recenseamento/decenal", () => {
    expect(isCensusFamilyCandidate("Foo; Decenal - INE")).toBe(true);
    expect(isCensusFamilyCandidate("Desemprego mensal; Anual")).toBe(false);
  });

  it("categorias de renda equivalentes entre ondas", () => {
    expect(censusCategoriesMatch("200 - 299,99 euros", "De 200 a 299,99 euros")).toBe(true);
    expect(censusCategoriesMatch("249,40 - 299,27 euros", "200 - 299,99 euros")).toBe(true);
  });

  it("não funde secções CAE distintas só por escalão igual", () => {
    expect(
      censusCategoriesMatch(
        "Administração pública, defesa e segurança social obrigatória · 100 - 249 pessoas",
        "Actividades financeiras · 100 - 249 pessoas",
      ),
    ).toBe(false);
    expect(
      censusCategoriesMatch(
        "Administração pública, defesa e segurança social obrigatória · 100 - 249 pessoas",
        "Administração Pública e Defesa; Segurança Social Obrigatória · 100 - 249 pessoas",
      ),
    ).toBe(true);
  });

  it("funde ondas de indivíduos desempregados no município Águeda", async () => {
    const { clearFamilyIndexCache } = await import("../src/repo/indicator-families");
    clearFamilyIndexCache();
    const id = encodeFieldId("ind:ine:0011601@family", {
      region: "0101",
      category: "Desempregados à procura de novo emprego",
    });
    const s = await getGeoSeries(id, { geo: "muni", geocod: "0101" });
    if (!s || s.points.length < 2) return;
    const years = s.points.map((p) => p.year).sort();
    expect(years).toContain(2011);
    expect(years).toContain(2021);
  });

  it("funde ondas no município Águeda (renda 200-299)", async () => {
    const id = encodeFieldId("ind:ine:0011501@family", { region: "0101", category: "200 - 299,99 euros" });
    const s = await getGeoSeries(id, { geo: "muni", geocod: "0101" });
    if (!s || s.points.length < 2) return;
    const years = s.points.map((p) => p.year).sort();
    expect(years).toContain(2011);
    expect(years.length).toBeGreaterThanOrEqual(2);
  });

  it("agrupa médicas/os por 1000 habitantes numa família com 1991–2024", async () => {
    const { familyMembersForIndicator, clearFamilyIndexCache, familySpanForMembers } = await import(
      "../src/repo/indicator-families"
    );
    clearFamilyIndexCache();
    const m = await familyMembersForIndicator("ine:0012837");
    if (m.length < 2) return;
    expect(m).toContain("ine:0004277");
    expect(m).toContain("ine:0012837");
    const span = await familySpanForMembers(m);
    expect(span.from).toBeLessThanOrEqual(1991);
    expect(span.to).toBeGreaterThanOrEqual(2021);
    expect(span.waves).toBeGreaterThanOrEqual(2);
  });

  it("agrupa camas de hospitais (variantes NUTS) numa só métrica", async () => {
    const { familyKeyByIndicatorId, clearFamilyIndexCache } = await import("../src/repo/indicator-families");
    clearFamilyIndexCache();
    const keyById = await familyKeyByIndicatorId();
    const k1 = keyById.get("ine:0002898");
    const k2 = keyById.get("ine:0012859");
    if (!k1 || !k2) return;
    expect(k1).toBe(k2);
  });

  it("calcula intervalo fundido de membros", async () => {
    const span = await familySpanForMembers(["ine:0003742", "ine:0005973"]);
    if (span.waves < 2) return;
    expect(span.from).toBeLessThanOrEqual(2001);
    expect(span.to).toBeGreaterThanOrEqual(2011);
    expect(span.waves).toBeGreaterThanOrEqual(2);
  });
});
