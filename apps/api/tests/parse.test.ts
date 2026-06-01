import { test, expect } from "bun:test";
import { parseBaseContract, parseEuroAmount, parseDate, extractNif } from "../src/sources/base-gov/parse";

test("parseEuroAmount lida com formato PT", () => {
  expect(parseEuroAmount("75.000,00 €")).toBe(75000);
  expect(parseEuroAmount("1.234.567,89 €")).toBe(1234567.89);
  expect(parseEuroAmount("")).toBeNull();
  expect(parseEuroAmount(undefined)).toBeNull();
});

test("parseDate normaliza para ISO", () => {
  expect(parseDate("2024-03-15")).toBe("2024-03-15");
  expect(parseDate("15-03-2024")).toBe("2024-03-15");
  expect(parseDate("15/03/2024")).toBe("2024-03-15");
  expect(parseDate("")).toBeNull();
});

test("extractNif apanha 9 dígitos", () => {
  expect(extractNif("506000000 - Empresa X, Lda")).toBe("506000000");
  expect(extractNif("Município de Exemplo")).toBeNull();
});

test("parseBaseContract mapeia campos-chave", () => {
  const c = parseBaseContract({
    idcontrato: 99,
    dataPublicacao: "2024-05-10",
    tipoprocedimento: "Ajuste Direto",
    adjudicante: "600000000 - Município de Exemplo",
    adjudicatarios: "506000000 - Empresa X, Lda",
    objectoContrato: "Aquisição de serviços",
    precoContratual: "75.000,00 €",
  });
  expect(c.id).toBe("99");
  expect(c.source).toBe("base.gov.pt");
  expect(c.procedureType).toBe("Ajuste Direto");
  expect(c.contractingAuthorityNif).toBe("600000000");
  expect(c.contractorNif).toBe("506000000");
  expect(c.valueEur).toBe(75000);
  expect(c.publicationDate).toBe("2024-05-10");
});
