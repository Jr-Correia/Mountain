/**
 * Parser puro do GLEIF — testado contra um FIXTURE REAL capturado da
 * GLEIF API v1 (apps/api/tests/fixtures/gleif-pt-lei.json), 5 registos LEI de
 * entidades portuguesas (legalAddress.country=PT). 100% sem rede, sem BD.
 */
import { describe, test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { mapLeiRecord } from "../src/sources/gleif/parse";

const fixture = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures", "gleif-pt-lei.json"), "utf-8"),
) as { meta: any; data: Record<string, unknown>[] };

const byLei = (lei: string) =>
  fixture.data.find((r) => (r as any).attributes?.lei === lei)!;

describe("mapLeiRecord — fixture real GLEIF PT", () => {
  test("o fixture é real (5 registos PT, total > 1000, paginação)", () => {
    expect(fixture.data.length).toBe(5);
    expect(fixture.meta.pagination.total).toBeGreaterThan(1000);
    expect(fixture.meta.pagination.lastPage).toBeGreaterThan(1);
    // todos têm legalAddress.country = PT
    for (const r of fixture.data) {
      expect((r as any).attributes.entity.legalAddress.country).toBe("PT");
    }
  });

  test("mapeia uma Lda (USOG) com NIPC/NIF em registration_id", () => {
    const m = mapLeiRecord(byLei("98450093B09B7B82BD30"));
    expect(m.id).toBe("98450093B09B7B82BD30");
    expect(m.lei).toBe("98450093B09B7B82BD30");
    expect(m.legalName).toBe("Wisdom Embrace - Lda");
    expect(m.country).toBe("PT");
    expect(m.legalForm).toBe("USOG");
    expect(m.status).toBe("ACTIVE");
    expect(m.registrationAuthority).toBe("RA000487"); // RNPC/IRN PT
    expect(m.registrationId).toBe("515985155");        // = NIPC/NIF (9 dígitos)
    expect(m.registrationId).toMatch(/^\d{9}$/);
    expect(m.raw).toMatchObject({ id: "98450093B09B7B82BD30" });
  });

  test("mapeia uma S.A. (DFE5) — forma legal distinta preservada", () => {
    const m = mapLeiRecord(byLei("894500O2PTKCCYXEO910"));
    expect(m.legalForm).toBe("DFE5");
    expect(m.registrationId).toBe("504496956");
    expect(m.legalName).toContain("EQUIPAMENTOS INDUSTRIAIS");
  });

  test("todos os 5 registos mapeiam com id estável, raw preservado e NIF de 9 dígitos", () => {
    for (const r of fixture.data) {
      const m = mapLeiRecord(r);
      expect(m.id).toMatch(/^[A-Z0-9]{20}$/); // LEI = 20 chars alfanuméricos
      expect(m.id).toBe(m.lei);
      expect(m.country).toBe("PT");
      expect(m.status).toBe("ACTIVE");
      expect(m.registrationId).toMatch(/^\d{9}$/); // NIPC/NIF PT
      expect(m.raw).toBe(r);
    }
    // ids únicos
    const ids = new Set(fixture.data.map((r) => mapLeiRecord(r).id));
    expect(ids.size).toBe(5);
  });
});

describe("mapLeiRecord — robustez (objetos crafted, 100% puro)", () => {
  test("campos em falta → null (mas mantém o lei)", () => {
    const m = mapLeiRecord({
      type: "lei-records",
      id: "1234567890ABCDEFGHIJ",
      attributes: { lei: "1234567890ABCDEFGHIJ", entity: {} },
    });
    expect(m.lei).toBe("1234567890ABCDEFGHIJ");
    expect(m.legalName).toBeNull();
    expect(m.country).toBeNull();
    expect(m.legalForm).toBeNull();
    expect(m.status).toBeNull();
    expect(m.registrationAuthority).toBeNull();
    expect(m.registrationId).toBeNull();
  });

  test("legalForm.id e registeredAt.id ausentes (objeto sem chave) → null", () => {
    const m = mapLeiRecord({
      attributes: {
        lei: "AAAAAAAAAAAAAAAAAAAA",
        entity: {
          legalName: { name: "Empresa X" },
          legalForm: { id: null, other: "ALGO" },
          registeredAt: {},
          status: "INACTIVE",
        },
      },
    });
    expect(m.legalName).toBe("Empresa X");
    expect(m.legalForm).toBeNull();
    expect(m.registrationAuthority).toBeNull();
    expect(m.status).toBe("INACTIVE");
  });

  test("registeredAs numérico é normalizado para string", () => {
    const m = mapLeiRecord({
      attributes: { lei: "BBBBBBBBBBBBBBBBBBBB", entity: { registeredAs: 504496956 } },
    });
    expect(m.registrationId).toBe("504496956");
  });

  test("usa o id JSON:API do recurso quando attributes.lei está ausente", () => {
    const m = mapLeiRecord({ id: "CCCCCCCCCCCCCCCCCCCC", attributes: { entity: {} } });
    expect(m.lei).toBe("CCCCCCCCCCCCCCCCCCCC");
    expect(m.id).toBe("CCCCCCCCCCCCCCCCCCCC");
  });

  test("registo sem lei nem id → lança (registo inválido)", () => {
    expect(() => mapLeiRecord({ attributes: { entity: {} } })).toThrow();
    expect(() => mapLeiRecord({})).toThrow();
  });

  test("strings com espaços são trimadas; vazias → null", () => {
    const m = mapLeiRecord({
      attributes: {
        lei: "DDDDDDDDDDDDDDDDDDDD",
        entity: { legalName: { name: "  Nome Trim  " }, registeredAs: "   " },
      },
    });
    expect(m.legalName).toBe("Nome Trim");
    expect(m.registrationId).toBeNull();
  });
});
