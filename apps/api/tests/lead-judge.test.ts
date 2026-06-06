/**
 * Juiz-IA dos leads de sanção — prompt puro, juízo via FakeLlm (determinístico),
 * e re-priorização em getLeads (coincidência afunda, provável sobe).
 */
import { describe, test, expect, beforeEach } from "bun:test";
import { sql } from "../src/db/client";
import { FakeLlm } from "../src/ask/llm";
import { refreshLeadMatViews } from "../src/matviews";
import { getLeads } from "../src/analysis/leads";
import { buildSanctionJudgeUser, judgeSanctionLead, buildTedJudgeUser, judgeTedLead, VerdictSchema } from "../src/analysis/lead-judge";
import { upsertLeadVerdicts } from "../src/repo/lead-verdicts";
import { resetEntities, resetSanctionsPep, resetLeiEntities, resetTedNotices } from "./helpers/db";
import { upsertSanctionsPep } from "../src/repo/sanctions-pep";
import { upsertTedNotices } from "../src/repo/ted";

const INPUT = {
  entityName: "Hotel do Caracol",
  nif: "512051895",
  cae: "55111 — Hotéis com restaurante",
  sanctionName: "Hotel Caracol",
  countries: ["cu"],
  datasets: ["us_cuba_sanctions"],
  similarity: 0.82,
};

describe("buildSanctionJudgeUser", () => {
  test("inclui entidade, sancionado, país, setor e semelhança", () => {
    const u = buildSanctionJudgeUser(INPUT);
    expect(u).toContain("Hotel do Caracol");
    expect(u).toContain("Hotel Caracol");
    expect(u).toContain("CU");
    expect(u).toContain("55111");
    expect(u).toContain("82%");
  });
});

describe("judgeSanctionLead (FakeLlm)", () => {
  test("devolve o veredicto do modelo, validado pelo schema", async () => {
    const llm = new FakeLlm({ complete: { verdict: "coincidencia", confidence: 0.9, reasoning: "Hotel PT homónimo de hotel cubano sancionado." } });
    const v = await judgeSanctionLead(llm, INPUT);
    expect(v.verdict).toBe("coincidencia");
    expect(v.confidence).toBe(0.9);
    expect(() => VerdictSchema.parse(v)).not.toThrow();
  });

  test("erro do modelo → fallback 'incerto' (tolerante)", async () => {
    const boom: any = { complete: async () => { throw new Error("timeout"); } };
    const v = await judgeSanctionLead(boom, INPUT);
    expect(v.verdict).toBe("incerto");
    expect(v.confidence).toBe(0);
  });
});

describe("juiz TED", () => {
  const TED_INPUT = {
    entityName: "TEIXEIRA DUARTE - ENGENHARIA E CONSTRUÇÕES S.A.",
    nif: "500097488", cae: "42990 — construção", tedSupplier: "Teixeira Duarte - Engenharia e Construções S.A",
    tedNotices: 5, tedValueEur: 7220135848, similarity: 0.99,
  };
  test("buildTedJudgeUser inclui as duas entidades + valor + semelhança", () => {
    const u = buildTedJudgeUser(TED_INPUT);
    expect(u).toContain("TEIXEIRA DUARTE");
    expect(u).toContain("Teixeira Duarte - Engenharia");
    expect(u).toContain("99%");
    expect(u).toContain("5");
  });
  test("judgeTedLead devolve o veredicto do modelo", async () => {
    const llm = new FakeLlm({ complete: { verdict: "provavel", confidence: 0.97, reasoning: "Mesma firma, nome próprio distintivo." } });
    const v = await judgeTedLead(llm, TED_INPUT);
    expect(v.verdict).toBe("provavel");
    expect(() => VerdictSchema.parse(v)).not.toThrow();
  });
  test("erro do modelo → 'incerto'", async () => {
    const v = await judgeTedLead({ complete: async () => { throw new Error("x"); } } as any, TED_INPUT);
    expect(v.verdict).toBe("incerto");
  });
});

describe("applyVerdict é kind-aware (via getLeads)", () => {
  const NIF = "500900900";
  beforeEach(async () => {
    await resetEntities(); await resetSanctionsPep(); await resetLeiEntities(); await resetTedNotices();
    await sql`TRUNCATE lead_verdicts`;
  });
  test("'provavel' num lead TED confirma identidade mas NÃO força severity alto", async () => {
    await sql`INSERT INTO entities (id, nif, name, num_contracts, as_contractor_value, source, raw)
      VALUES ('ENTTED1', ${NIF}, 'CONSTRUTORA EXEMPLO, S.A.', 3, 5000, 'test', ${sql.json({})})`;
    await upsertTedNotices([{
      id: "ted:JT1", noticeId: "JT1", title: "t", buyerName: "Câmara", buyerCountry: "PRT",
      supplierName: "CONSTRUTORA EXEMPLO, S.A.", valueEur: 8000, currency: "EUR", cpv: "45000000",
      procedureType: "open", publicationDate: "2026-01-01", url: null, raw: {},
    }]);
    await refreshLeadMatViews();
    await upsertLeadVerdicts([{ leadId: "ted:ENTTED1", kind: "ted", entityId: "ENTTED1", verdict: "provavel", confidence: 0.95, reasoning: "mesma", model: "test" }]);
    const ted = (await getLeads()).find((l) => l.kind === "ted")!;
    expect(ted.verdict).toBe("provavel");
    expect(ted.severity).not.toBe("alto"); // TED confirmado não é red flag de severidade
  });
});

describe("getLeads aplica o veredicto e re-prioriza", () => {
  const NIF = "500900900";
  beforeEach(async () => {
    await resetEntities(); await resetSanctionsPep(); await resetLeiEntities(); await resetTedNotices();
    await sql`TRUNCATE lead_verdicts`;
  });

  async function seedSanctionLead() {
    await sql`INSERT INTO entities (id, nif, name, num_contracts, as_contractor_value, source, raw)
      VALUES ('ENTLEAD1', ${NIF}, 'IDRONAUT TESTE, LDA', 4, 250000, 'test', ${sql.json({})})`;
    await upsertSanctionsPep([{
      id: "SANCLEAD1", schema: "Company", name: "Idronaut Teste Lda", aliases: [],
      countries: ["it"], topics: ["sanction"], datasets: ["us_ofac_sdn"], birthDate: null, url: null, raw: {},
    }]);
    await refreshLeadMatViews();
  }

  test("'coincidencia' afunda o lead para severity baixo", async () => {
    await seedSanctionLead();
    await upsertLeadVerdicts([{
      leadId: "sancao:ENTLEAD1:SANCLEAD1", kind: "sancao", entityId: "ENTLEAD1",
      verdict: "coincidencia", confidence: 0.9, reasoning: "homónimo", model: "test",
    }]);
    const lead = (await getLeads()).find((l) => l.kind === "sancao")!;
    expect(lead.verdict).toBe("coincidencia");
    expect(lead.severity).toBe("baixo");
    expect(lead.reasoning).toBe("homónimo");
  });

  test("'provavel' mantém o lead em severity alto", async () => {
    await seedSanctionLead();
    await upsertLeadVerdicts([{
      leadId: "sancao:ENTLEAD1:SANCLEAD1", kind: "sancao", entityId: "ENTLEAD1",
      verdict: "provavel", confidence: 0.95, reasoning: "mesma empresa", model: "test",
    }]);
    const lead = (await getLeads()).find((l) => l.kind === "sancao")!;
    expect(lead.verdict).toBe("provavel");
    expect(lead.severity).toBe("alto");
    expect(lead.score).toBeGreaterThanOrEqual(88);
  });
});
