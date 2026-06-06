import { test, expect, describe, beforeEach } from "bun:test";
import { resetRegulatedEntities } from "./helpers/db";
import { upsertRegulatedEntities } from "../src/repo/regulated-entities";
import { sql } from "../src/db/client";
import type { RegulatedEntity } from "../src/repo/regulated-entities";

const mk = (over: Partial<RegulatedEntity> = {}): RegulatedEntity => ({
  id: "cmvm:nao-autorizado:teste-001",
  regulator: "CMVM",
  category: "nao-autorizado",
  entityName: "ENTIDADE FRAUDULENTA LDA",
  nif: null,
  status: "alerta",
  detail: { authority: "CMVM", alertDate: "2026-01-19" },
  url: null,
  raw: { title: "CMVM alerta os investidores sobre a ENTIDADE FRAUDULENTA LDA" },
  ...over,
});

describe("upsertRegulatedEntities — round-trip DB", () => {
  beforeEach(async () => {
    await resetRegulatedEntities();
  });

  test("insere 2 entidades e devolve a contagem correcta", async () => {
    const n = await upsertRegulatedEntities([
      mk({ id: "cmvm:nao-autorizado:a-001" }),
      mk({ id: "cmvm:nao-autorizado:a-002" }),
    ]);
    expect(n).toBe(2);
    const [{ count }] = await sql`SELECT count(*)::int as count FROM regulated_entities`;
    expect(count).toBe(2);
  });

  test("upsert é idempotente — segunda chamada não duplica", async () => {
    const row = mk({ id: "cmvm:nao-autorizado:idem-001" });
    await upsertRegulatedEntities([row]);
    await upsertRegulatedEntities([row]);
    const [{ count }] = await sql`SELECT count(*)::int as count FROM regulated_entities WHERE id = 'cmvm:nao-autorizado:idem-001'`;
    expect(count).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertRegulatedEntities([mk({ id: "cmvm:nao-autorizado:upd", status: "alerta" })]);
    await upsertRegulatedEntities([mk({ id: "cmvm:nao-autorizado:upd", status: "cancelado" })]);
    const [r] = await sql`SELECT status FROM regulated_entities WHERE id = 'cmvm:nao-autorizado:upd'`;
    expect(r.status).toBe("cancelado");
  });

  test("default regulator='CMVM' aplica-se quando ausente", async () => {
    // força regulator vazio → repo aplica 'CMVM'
    await upsertRegulatedEntities([mk({ id: "cmvm:nao-autorizado:def", regulator: undefined as any })]);
    const [r] = await sql`SELECT regulator FROM regulated_entities WHERE id = 'cmvm:nao-autorizado:def'`;
    expect(r.regulator).toBe("CMVM");
  });

  test("lê de volta detail jsonb e url", async () => {
    await upsertRegulatedEntities([
      mk({
        id: "cmvm:nao-autorizado:detail",
        detail: { authority: "FCA - Financial Conduct Authority", alertDate: "2026-05-22" },
        url: "https://www.fca.org.uk/news/warnings/swelfbroker",
      }),
    ]);
    const [r] = await sql`SELECT detail, url, category FROM regulated_entities WHERE id = 'cmvm:nao-autorizado:detail'`;
    expect(r.detail).toMatchObject({ authority: "FCA - Financial Conduct Authority", alertDate: "2026-05-22" });
    expect(r.url).toBe("https://www.fca.org.uk/news/warnings/swelfbroker");
    expect(r.category).toBe("nao-autorizado");
  });

  test("nif preenchido permite join com entities (índice nif)", async () => {
    await upsertRegulatedEntities([
      mk({ id: "cmvm:intermediario:x", category: "intermediario", nif: "500697256", entityName: "INTERMEDIÁRIO SA" }),
    ]);
    const [r] = await sql`SELECT nif FROM regulated_entities WHERE id = 'cmvm:intermediario:x'`;
    expect(r.nif).toBe("500697256");
  });

  test("detail null é aceite", async () => {
    const n = await upsertRegulatedEntities([mk({ id: "cmvm:nao-autorizado:nodetail", detail: null })]);
    expect(n).toBe(1);
    const [r] = await sql`SELECT detail FROM regulated_entities WHERE id = 'cmvm:nao-autorizado:nodetail'`;
    expect(r.detail).toBeNull();
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertRegulatedEntities([])).toBe(0);
  });

  test("dedupe por id dentro do mesmo lote", async () => {
    const n = await upsertRegulatedEntities([
      mk({ id: "cmvm:nao-autorizado:dup", status: "a" }),
      mk({ id: "cmvm:nao-autorizado:dup", status: "b" }),
    ]);
    expect(n).toBe(1);
    const [r] = await sql`SELECT status FROM regulated_entities WHERE id = 'cmvm:nao-autorizado:dup'`;
    expect(r.status).toBe("b");
  });
});
