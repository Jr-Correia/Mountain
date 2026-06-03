import { test, expect } from "bun:test";
import { parseUsDate, parseUsNumber, parseDadosGovContract } from "../src/sources/dados-gov/contracts";

test("parseUsDate converte M/D/YY e M/D/YYYY", () => {
  expect(parseUsDate("12/4/25")).toBe("2025-12-04");
  expect(parseUsDate("2/23/26")).toBe("2026-02-23");
  expect(parseUsDate("11/13/2025")).toBe("2025-11-13");
  expect(parseUsDate("2025-01-09")).toBe("2025-01-09");
  expect(parseUsDate(null)).toBeNull();
  expect(parseUsDate("")).toBeNull();
});

test("parseUsNumber trata ponto decimal e milhares com vírgula", () => {
  expect(parseUsNumber("9000.00")).toBe(9000);
  expect(parseUsNumber("1,234,567.89")).toBe(1234567.89);
  expect(parseUsNumber("0.00")).toBe(0);
  expect(parseUsNumber(4500.5)).toBe(4500.5);
  expect(parseUsNumber(null)).toBeNull();
  expect(parseUsNumber("")).toBeNull();
});

test("parseDadosGovContract mapeia uma linha real do XLSX", () => {
  const c = parseDadosGovContract({
    idcontrato: "12014814",
    tipoContrato: "Aquisição de serviços",
    tipoprocedimento: "Ajuste Direto Regime Geral",
    objectoContrato: "Aquisição de serviços X",
    adjudicante: "600052737 - Serviços de Ação Social do IPC",
    adjudicatarios: "515615021 - XpertGo, Lda",
    dataPublicacao: "12/4/25",
    dataCelebracaoContrato: "2/23/26",
    precoContratual: "9000.00",
    PrecoTotalEfetivo: "0.00",
    CPV: "72210000-0 - Serviços de programação",
    LocalExecucao: "Portugal, Coimbra, Coimbra",
  });
  expect(c.id).toBe("12014814");
  expect(c.source).toBe("dados.gov.pt/portal-base");
  expect(c.valueEur).toBe(9000);
  expect(c.finalValueEur).toBeNull(); // "0.00" não conta
  expect(c.publicationDate).toBe("2025-12-04");
  expect(c.contractingAuthorityNif).toBe("600052737");
  expect(c.contractorNif).toBe("515615021");
  expect(c.cpv).toContain("72210000");
});

test("PrecoTotalEfetivo > 0 vira finalValueEur", () => {
  const c = parseDadosGovContract({ idcontrato: "1", precoContratual: "100.00", PrecoTotalEfetivo: "140.50" });
  expect(c.finalValueEur).toBe(140.5);
});
