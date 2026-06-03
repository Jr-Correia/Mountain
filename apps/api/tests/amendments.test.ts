import { test, expect, describe, beforeEach } from "bun:test";
import { resetAmendments, resetContracts } from "./helpers/db";
import { parseAmendment } from "../src/sources/dados-gov/amendments";
import { upsertAmendments, amendmentsForContract } from "../src/repo/amendments";
import { upsertContracts } from "../src/repo/contracts";
import { detectAditamentos } from "../src/analysis/signals";
import type { Contract } from "../src/domain/contract";

const mkC = (over: Partial<Contract>): Contract => ({
  id: "x", source: "t", publicationDate: "2025-01-01", signingDate: "2025-01-01",
  contractType: null, procedureType: "Concurso público", contractingAuthority: "Câmara X",
  contractingAuthorityNif: null, contractor: "Empresa Y", contractorNif: null,
  objectDescription: "obra", cpv: null, valueEur: 100000, finalValueEur: null,
  priceChangeReason: null, executionLocation: null, raw: {}, ...over,
});

describe("parseAmendment", () => {
  test("mapeia uma modificação real (data DD/MM/YYYY, preço numérico)", () => {
    const a = parseAmendment({
      idcontrato: "12404873",
      modifContratoFundamento: "Alteração anormal e imprevisível das circunstâncias (Art. 312.º)",
      modifContratoTipoAto: "Acordo entre as partes",
      modifContratoData: "21/05/2026 00:00:00",
      modifContratoPrecoAlterado: 1694038.5,
      modifPrazoExecucao: "365",
      modifDataPublicacao: "21/05/2026 00:00:00",
      Ano: 2026,
    });
    expect(a.contractId).toBe("12404873");
    expect(a.amendmentDate).toBe("2026-05-21"); // DD/MM/YYYY → ISO, hora removida
    expect(a.alteredPrice).toBe(1694038.5);
    expect(a.executionDeadline).toBe(365);
    expect(a.year).toBe(2026);
    expect(a.actType).toBe("Acordo entre as partes");
    expect(a.id.startsWith("mod-")).toBe(true);
  });

  test("preço alterado em string converte para número", () => {
    const a = parseAmendment({ idcontrato: "1", modifContratoPrecoAlterado: "50000.5" });
    expect(a.alteredPrice).toBe(50000.5);
  });
});

describe("upsert + amendmentsForContract", () => {
  beforeEach(async () => { await resetAmendments(); });

  test("guarda e devolve as modificações de um contrato por ordem", async () => {
    await upsertAmendments([
      parseAmendment({ idcontrato: "C9", modifContratoData: "10/02/2025 00:00:00", modifContratoPrecoAlterado: 200, modifContratoTipoAto: "B" }),
      parseAmendment({ idcontrato: "C9", modifContratoData: "05/01/2025 00:00:00", modifContratoPrecoAlterado: 100, modifContratoTipoAto: "A" }),
      parseAmendment({ idcontrato: "OUTRO", modifContratoData: "01/01/2025 00:00:00", modifContratoPrecoAlterado: 1 }),
    ]);
    const r = await amendmentsForContract("C9");
    expect(r.length).toBe(2);
    expect(r[0].amendmentDate).toBe("2025-01-05"); // ordem cronológica asc
    expect(r[1].amendmentDate).toBe("2025-02-10");
  });

  test("upsert é idempotente (mesma modificação não duplica)", async () => {
    const raw = { idcontrato: "C1", modifContratoData: "01/03/2025 00:00:00", modifContratoPrecoAlterado: 500, modifContratoFundamento: "X" };
    await upsertAmendments([parseAmendment(raw)]);
    await upsertAmendments([parseAmendment(raw)]);
    const r = await amendmentsForContract("C1");
    expect(r.length).toBe(1);
  });
});

describe("detectAditamentos", () => {
  beforeEach(async () => { await resetContracts(); await resetAmendments(); });

  test("contrato com 2 modificações é sinalizado", async () => {
    await upsertContracts([mkC({ id: "K1", valueEur: 100000 })]);
    await upsertAmendments([
      parseAmendment({ idcontrato: "K1", modifContratoData: "01/02/2025 00:00:00", modifContratoPrecoAlterado: 120000 }),
      parseAmendment({ idcontrato: "K1", modifContratoData: "01/04/2025 00:00:00", modifContratoPrecoAlterado: 160000 }),
    ]);
    const r = await detectAditamentos();
    expect(r.length).toBe(1);
    expect(r[0].contractIds).toEqual(["K1"]);
    expect(r[0].contractCount).toBe(2);
  });

  test("1 modificação que escala > 150% também é sinalizada", async () => {
    await upsertContracts([mkC({ id: "K2", valueEur: 100000 })]);
    await upsertAmendments([parseAmendment({ idcontrato: "K2", modifContratoData: "01/02/2025 00:00:00", modifContratoPrecoAlterado: 200000 })]);
    const r = await detectAditamentos();
    expect(r.some((s) => s.contractIds[0] === "K2")).toBe(true);
  });

  test("1 modificação sem escalada não dispara", async () => {
    await upsertContracts([mkC({ id: "K3", valueEur: 100000 })]);
    await upsertAmendments([parseAmendment({ idcontrato: "K3", modifContratoData: "01/02/2025 00:00:00", modifContratoPrecoAlterado: 105000 })]);
    const r = await detectAditamentos();
    expect(r.some((s) => s.contractIds[0] === "K3")).toBe(false);
  });
});
