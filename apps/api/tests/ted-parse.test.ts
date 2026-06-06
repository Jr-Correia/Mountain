/**
 * Parser puro do TED — testado contra um FIXTURE REAL capturado da
 * TED Search API v3 (apps/api/tests/fixtures/ted-pt-notices.json), composto por
 * 4 contract-notices (cn-standard) + 1 contract-award (can-standard) de
 * compradores portugueses. 100% sem rede.
 */
import { describe, test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mapTedNotice, pickLang, tedDate } from "../src/sources/ted/parse";

const fixture = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures", "ted-pt-notices.json"), "utf-8"),
) as { notices: Record<string, unknown>[]; totalNoticeCount: number };

const byId = (pub: string) =>
  fixture.notices.find((n) => n["publication-number"] === pub)!;

describe("mapTedNotice — fixture real TED PT", () => {
  test("o fixture é real (5 notices, total elevado, mistura cn/can)", () => {
    expect(fixture.notices.length).toBe(5);
    expect(fixture.totalNoticeCount).toBeGreaterThan(1000);
    const types = fixture.notices.map((n) => n["notice-type"]);
    expect(types).toContain("cn-standard");
    expect(types).toContain("can-standard");
  });

  test("mapeia a adjudicação (can-standard 387378-2026) com supplier e valor", () => {
    const m = mapTedNotice(byId("387378-2026"));
    expect(m.id).toBe("ted:387378-2026");
    expect(m.noticeId).toBe("387378-2026");
    expect(m.buyerCountry).toBe("PRT");
    // buyer-name multilingue → prefere PT
    expect(m.buyerName).toContain("Ministério da Saúde");
    // winner-name multilingue (array) → 1.º adjudicatário
    expect(m.supplierName).toBe("LATD DIGITAL ENABLERS, LDA");
    expect(m.valueEur).toBe(408470.93);
    expect(m.currency).toBe("EUR");
    // classification-cpv tem duplicados → fica o 1.º
    expect(m.cpv).toBe("72500000");
    expect(m.procedureType).toBe("open");
    expect(m.publicationDate).toBe("2026-06-05");
    // título PT presente
    expect(m.title && m.title.length).toBeGreaterThan(0);
    // url HTML (PT preferido)
    expect(m.url).toContain("ted.europa.eu");
    expect(m.url).toContain("387378-2026");
  });

  test("contract-notice (cn-standard) não tem supplier mas tem valor/cpv", () => {
    const m = mapTedNotice(byId("386602-2026"));
    expect(m.id).toBe("ted:386602-2026");
    expect(m.supplierName).toBeNull();          // sem winner-name
    expect(m.buyerCountry).toBe("PRT");
    expect(m.cpv).toBe("72500000");
    expect(typeof m.valueEur === "number" || m.valueEur === null).toBe(true);
    expect(m.raw).toMatchObject({ "publication-number": "386602-2026" });
  });

  test("todos os 5 notices mapeiam com id estável e raw preservado", () => {
    for (const n of fixture.notices) {
      const m = mapTedNotice(n);
      expect(m.id).toMatch(/^ted:/);
      expect(m.noticeId).toBeTruthy();
      expect(m.raw).toBe(n);
    }
    // ids únicos
    const ids = new Set(fixture.notices.map((n) => mapTedNotice(n).id));
    expect(ids.size).toBe(5);
  });
});

describe("pickLang — campo multilingue do TED", () => {
  test("prefere PT (por) sobre EN", () => {
    expect(pickLang({ eng: ["English Co"], por: ["Empresa PT"] })).toBe("Empresa PT");
  });
  test("aceita valores string (notice-title)", () => {
    expect(pickLang({ por: "Título PT", eng: "EN title" })).toBe("Título PT");
  });
  test("cai para outro idioma se PT/EN ausentes", () => {
    expect(pickLang({ hun: ["Magyar"] })).toBe("Magyar");
  });
  test("string simples e null", () => {
    expect(pickLang("plain")).toBe("plain");
    expect(pickLang(null)).toBeNull();
    expect(pickLang({})).toBeNull();
    expect(pickLang({ por: [""] })).toBeNull();
  });
});

describe("tedDate — normalização de data", () => {
  test("remove offset de timezone", () => {
    expect(tedDate("2026-06-05+02:00")).toBe("2026-06-05");
    expect(tedDate("2016-06-04+02:00")).toBe("2016-06-04");
  });
  test("aceita data ISO simples", () => {
    expect(tedDate("2026-01-15")).toBe("2026-01-15");
  });
  test("null/inválido → null", () => {
    expect(tedDate(null)).toBeNull();
    expect(tedDate("sem data")).toBeNull();
  });
});
