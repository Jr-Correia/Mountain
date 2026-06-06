/**
 * Leads de cruzamento — round-trip: insere fixtures mínimas em entities +
 * lei_entities/sanctions_pep/ted_notices, refresca as MVs (migração 046) e
 * verifica que getLeads() devolve um lead por cada tipo, com a forma correta.
 */
import { describe, test, expect, beforeEach } from "bun:test";
import { sql } from "../src/db/client";
import { refreshLeadMatViews } from "../src/matviews";
import { getLeads, getLeadsSummary, leadsForEntity } from "../src/analysis/leads";
import { upsertLeiEntities } from "../src/repo/lei-entities";
import { upsertSanctionsPep } from "../src/repo/sanctions-pep";
import { upsertTedNotices } from "../src/repo/ted";
import { resetEntities, resetLeiEntities, resetSanctionsPep, resetTedNotices, resetEuGrants,
  resetMediaOwnership, resetMpInterests, resetCertifiedEntities, resetElectedOfficials } from "./helpers/db";

const NIF = "500900900";

async function seedEntity() {
  await sql`
    INSERT INTO entities (id, nif, name, num_contracts, as_contractor_count, as_contractor_value, as_authority_count, as_authority_value, source, raw)
    VALUES ('ENTLEAD1', ${NIF}, 'IDRONAUT TESTE, LDA', 4, 4, 250000, 0, 0, 'test', ${sql.json({})})`;
}

async function seed() {
  await seedEntity();
  // LEI exato por NIF (registration_id = nif).
  await upsertLeiEntities([{
    id: "LEILEAD1", lei: "TESTLEI00000000LEAD1", legalName: "Idronaut Teste, Lda",
    country: "PT", legalForm: "USOG", status: "ACTIVE",
    registrationAuthority: "RA000487", registrationId: NIF, raw: {},
  }]);
  // Sancionado (empresa) com nome quase-igual.
  await upsertSanctionsPep([{
    id: "SANCLEAD1", schema: "Company", name: "Idronaut Teste Lda", aliases: [],
    countries: ["it"], topics: ["sanction"], datasets: ["us_ofac_sdn"],
    birthDate: null, url: "https://os/x", raw: {},
  }]);
  // Adjudicatário TED com nome igual.
  await upsertTedNotices([{
    id: "ted:LEAD1", noticeId: "LEAD1", title: "t", buyerName: "Câmara X",
    buyerCountry: "PRT", supplierName: "IDRONAUT TESTE, LDA", valueEur: 90000,
    currency: "EUR", cpv: "45000000", procedureType: "open",
    publicationDate: "2026-01-01", url: "https://ted/x", raw: {},
  }]);
  await refreshLeadMatViews();
}

describe("leads de cruzamento", () => {
  beforeEach(async () => {
    await resetEntities();
    await resetLeiEntities();
    await resetSanctionsPep();
    await resetTedNotices();
    await resetEuGrants();
    await resetMediaOwnership();
    await resetMpInterests();
    await resetCertifiedEntities();
    await resetElectedOfficials();
  });

  test("novos cruzamentos: media/interesses/certificada/eleito na ficha da entidade", async () => {
    const NM = "MARIA SILVA TESTE EXEMPLO";
    await sql`INSERT INTO entities (id, nif, name, num_contracts, as_contractor_value, source, raw)
      VALUES ('ENTX', '599888777', ${NM}, 5, 100000, 'test', ${sql.json({})})`;
    await sql`INSERT INTO media_ownership (id, media_outlet, owner_name, role, raw)
      VALUES ('M1', 'Jornal Teste', ${NM}, 'operador', ${sql.json({})})`;
    await sql`INSERT INTO mp_interests (id, deputy_name, category, entity_name, raw)
      VALUES ('I1', 'Deputado Y', 'participacao-social', ${NM}, ${sql.json({})})`;
    await sql`INSERT INTO certified_entities (id, nif, name, certifier, status, areas, raw)
      VALUES ('C1', '599888777', ${NM}, 'DGERT', 'ativa', ${sql.array(["Formação"])}, ${sql.json({})})`;
    await sql`INSERT INTO elected_officials (id, person_name, office, municipality, party, raw)
      VALUES ('E1', ${NM}, 'presidente_junta_freguesia', 'Lisboa', 'PS', ${sql.json({})})`;
    await refreshLeadMatViews();
    const kinds = (await leadsForEntity("ENTX")).map((l) => l.kind).sort();
    expect(kinds).toEqual(["certificada", "eleito", "interesses", "media"]);
  });

  test("subsidio: entidade com subsídio + contrato gera lead", async () => {
    await seedEntity();
    await sql`INSERT INTO eu_grants (id, programme, fund, beneficiary_name, beneficiary_nif, operation_title, approved_amount, paid_amount, raw)
      VALUES ('GLEAD1', 'PRR', 'FEDER', 'Idronaut', ${NIF}, 'op', 100000, 80000, ${sql.json({})})`;
    await refreshLeadMatViews();
    const subs = (await leadsForEntity("ENTLEAD1")).find((l) => l.kind === "subsidio")!;
    expect(subs).toBeDefined();
    expect(subs.matched).toContain("subsídios");
    expect(subs.detail).toContain("PRR");
    expect(subs.source).toBe("eu_grants");
  });

  test("leadsForEntity devolve os leads da entidade (sancao, ted, lei)", async () => {
    await seed();
    const leads = await leadsForEntity("ENTLEAD1");
    expect(leads.map((l) => l.kind).sort()).toEqual(["lei", "sancao", "ted"]);
    expect(leads.every((l) => l.entityId === "ENTLEAD1")).toBe(true);
    const ted = leads.find((l) => l.kind === "ted")!;
    expect(ted.matched).toBe("IDRONAUT TESTE, LDA"); // supplier_sample da MV
    expect(await leadsForEntity("ENTNAO_EXISTE")).toEqual([]);
  });

  test("getLeads devolve um lead por cada tipo (sancao, ted, lei)", async () => {
    await seed();
    const leads = await getLeads();
    const kinds = leads.map((l) => l.kind).sort();
    expect(kinds).toEqual(["lei", "sancao", "ted"]);
    for (const l of leads) {
      expect(l.entityId).toBe("ENTLEAD1");
      expect(l.entityName).toBe("IDRONAUT TESTE, LDA");
      expect(l.score).toBeGreaterThan(0);
      expect(["alto", "medio", "baixo"]).toContain(l.severity);
    }
  });

  test("o lead de sanção liga à fonte e à semelhança", async () => {
    await seed();
    const sanc = (await getLeads()).find((l) => l.kind === "sancao")!;
    expect(sanc.source).toBe("OpenSanctions");
    expect(sanc.similarity).toBeGreaterThanOrEqual(0.82);
    expect(sanc.detail).toContain("Idronaut Teste Lda");
    expect(sanc.severity).toBe("alto"); // sancionado ↔ contratante é red flag
  });

  test("o lead LEI é exato (sem similaridade) e aponta ao GLEIF", async () => {
    await seed();
    const lei = (await getLeads()).find((l) => l.kind === "lei")!;
    expect(lei.similarity).toBeNull();
    expect(lei.matched).toBe("TESTLEI00000000LEAD1");
    expect(lei.source).toBe("GLEIF");
  });

  test("resumo agrega por tipo", async () => {
    await seed();
    const summary = await getLeadsSummary();
    const byKind = Object.fromEntries(summary.map((s) => [s.kind, s.count]));
    expect(byKind.sancao).toBe(1);
    expect(byKind.ted).toBe(1);
    expect(byKind.lei).toBe(1);
  });

  test("entidade sem cruzamento não gera leads", async () => {
    await sql`INSERT INTO entities (id, nif, name, num_contracts, as_contractor_value, source, raw)
      VALUES ('ENTNONE', '111222333', 'EMPRESA SEM CRUZAMENTO XYZ, LDA', 2, 1000, 'test', ${sql.json({})})`;
    await refreshLeadMatViews();
    const leads = await getLeads();
    expect(leads.length).toBe(0);
  });
});
