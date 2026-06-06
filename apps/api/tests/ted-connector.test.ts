/**
 * Conector + repo do TED — round-trip em BD via páginas injetadas (sem rede).
 * Usa o fixture REAL (ted-pt-notices.json) como página 1 e uma 2.ª página
 * sintética mínima para exercitar a paginação e a idempotência.
 */
import { describe, test, expect, beforeEach } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ingestTed, buildTedQuery } from "../src/sources/ted/connector";
import { upsertTedNotices, type TedNotice } from "../src/repo/ted";
import { resetTedNotices } from "./helpers/db";
import { sql } from "../src/db/client";

const page1 = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures", "ted-pt-notices.json"), "utf-8"),
) as Record<string, unknown>;

// Página 2 sintética: 1 notice extra (id distinto) para testar a soma entre páginas.
const page2 = {
  notices: [
    {
      "publication-number": "999999-2026",
      "publication-date": "2026-05-01+02:00",
      "buyer-country": ["PRT"],
      "buyer-name": { por: ["Câmara Municipal de Teste"] },
      "winner-name": { por: ["FORNECEDOR TESTE SA"] },
      "notice-title": { por: "Obra de teste" },
      "total-value": 123456.78,
      "classification-cpv": ["45000000"],
      "procedure-type": "open",
      "notice-type": "can-standard",
      links: { html: { POR: "https://ted.europa.eu/pt/notice/-/detail/999999-2026" } },
    },
  ],
  totalNoticeCount: 101136,
};

const mkNotice = (over: Partial<TedNotice> = {}): TedNotice => ({
  id: "ted:TEST-001",
  noticeId: "TEST-001",
  title: "Concurso Teste",
  buyerName: "Entidade Teste",
  buyerCountry: "PRT",
  supplierName: "Fornecedor Teste SA",
  valueEur: 1000.5,
  currency: "EUR",
  cpv: "30000000",
  procedureType: "open",
  publicationDate: "2026-03-03",
  url: "https://ted.europa.eu/pt/notice/-/detail/TEST-001",
  raw: { "publication-number": "TEST-001" },
  ...over,
});

describe("buildTedQuery", () => {
  test("default PT, ordena por data desc", () => {
    expect(buildTedQuery({})).toBe("buyer-country=PRT SORT BY publication-date DESC");
  });
  test("filtro since → publication-date>=YYYYMMDD", () => {
    expect(buildTedQuery({ since: "2026-01-01" })).toBe(
      "buyer-country=PRT AND publication-date>=20260101 SORT BY publication-date DESC",
    );
  });
  test("país personalizável", () => {
    expect(buildTedQuery({ country: "esp" })).toContain("buyer-country=ESP");
  });
});

describe("ingestTed — páginas injetadas (sem rede)", () => {
  beforeEach(async () => {
    await resetTedNotices();
  });

  test("ingere o fixture real (5) + página 2 (1) = 6 notices, 2 páginas", async () => {
    const res = await ingestTed({ pages: [page1, page2] });
    expect(res.pages).toBe(2);
    expect(res.notices).toBe(6);
    expect(res.skipped).toBe(0);
    expect(res.total).toBe(101136);

    const [{ count }] = await sql`SELECT count(*)::int AS count FROM ted_notices`;
    expect(count).toBe(6);
  });

  test("persiste campos críticos da adjudicação real", async () => {
    await ingestTed({ pages: [page1] });
    const [row] = await sql`SELECT * FROM ted_notices WHERE id = 'ted:387378-2026'`;
    expect(row.notice_id).toBe("387378-2026");
    expect(row.buyer_country).toBe("PRT");
    expect(row.supplier_name).toBe("LATD DIGITAL ENABLERS, LDA");
    expect(Number(row.value_eur)).toBe(408470.93);
    expect(row.currency).toBe("EUR");
    expect(row.cpv).toBe("72500000");
    expect(row.procedure_type).toBe("open");
    expect(row.publication_date.toISOString().slice(0, 10)).toBe("2026-06-05");
    expect(row.url).toContain("387378-2026");
    expect(row.raw).toMatchObject({ "publication-number": "387378-2026" });
  });

  test("é idempotente — segunda corrida não duplica", async () => {
    await ingestTed({ pages: [page1, page2] });
    await ingestTed({ pages: [page1, page2] });
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM ted_notices`;
    expect(count).toBe(6);
  });

  test("tolerante — notice inválido (sem publication-number) não derruba a corrida", async () => {
    const bad = { notices: [{ "buyer-name": { por: ["X"] } }], totalNoticeCount: 1 };
    const res = await ingestTed({ pages: [bad as any] });
    // mapTedNotice não lança (id = ted:unknown), portanto upserta 1 e skipped=0
    expect(res.notices + res.skipped).toBe(1);
    expect(res.pages).toBe(1);
  });

  test("página vazia → 0 notices", async () => {
    const res = await ingestTed({ pages: [{ notices: [], totalNoticeCount: 0 }] });
    expect(res.notices).toBe(0);
  });
});

describe("upsertTedNotices — round-trip direto", () => {
  beforeEach(async () => {
    await resetTedNotices();
  });

  test("insere 2 e devolve contagem", async () => {
    const n = await upsertTedNotices([
      mkNotice({ id: "ted:A-1", noticeId: "A-1" }),
      mkNotice({ id: "ted:A-2", noticeId: "A-2" }),
    ]);
    expect(n).toBe(2);
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM ted_notices`;
    expect(count).toBe(2);
  });

  test("dedupe por id dentro do lote", async () => {
    const n = await upsertTedNotices([
      mkNotice({ id: "ted:DUP" }),
      mkNotice({ id: "ted:DUP", valueEur: 2 }),
    ]);
    expect(n).toBe(1);
  });

  test("actualiza no segundo upsert", async () => {
    await upsertTedNotices([mkNotice({ id: "ted:UPD", valueEur: 100 })]);
    await upsertTedNotices([mkNotice({ id: "ted:UPD", valueEur: 9999.99 })]);
    const [row] = await sql`SELECT value_eur::float AS v FROM ted_notices WHERE id = 'ted:UPD'`;
    expect(row.v).toBe(9999.99);
  });

  test("campos nulos aceites", async () => {
    const n = await upsertTedNotices([
      mkNotice({ id: "ted:NIL", supplierName: null, valueEur: null, cpv: null }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT supplier_name, value_eur, cpv FROM ted_notices WHERE id = 'ted:NIL'`;
    expect(row.supplier_name).toBeNull();
    expect(row.value_eur).toBeNull();
    expect(row.cpv).toBeNull();
  });

  test("array vazio → 0", async () => {
    expect(await upsertTedNotices([])).toBe(0);
  });
});
