import { describe, it, expect, beforeEach } from "bun:test";
import { upsertLegalActs, getLegalAct, countLegalActs } from "../src/repo/legal-acts";
import { resetLegalActs } from "./helpers/db";

describe("legal-acts repo", () => {
  beforeEach(async () => {
    await resetLegalActs();
  });

  it("upsert 2 atos e conta corretamente", async () => {
    const n = await upsertLegalActs([
      {
        id: "test-dre-001",
        eli: "/eli/despacho/123/2024/01/02/p/dre",
        type: "Despacho",
        number: "123/2024",
        date: "2024-01-02",
        series: "1",
        issuer: "Ministério da Saúde",
        summary: "Nomeia João Silva para diretor regional",
        fullText: "Texto completo do despacho de nomeação...",
        url: "https://diariodarepublica.pt/dr/detalhe/despacho/123-2024-12345",
        raw: { id: 1, doc_type: "Despacho", number: "123/2024", notes: "Nomeia João Silva" },
      },
      {
        id: "test-dre-002",
        type: "Aviso",
        number: "456/2024",
        date: "2024-01-03",
        series: "2",
        issuer: "Presidência do Conselho de Ministros",
        summary: "Concurso para provimento de vagas de técnico superior",
        raw: { id: 2, doc_type: "Aviso", number: "456/2024" },
      },
    ]);
    expect(n).toBe(2);
    const total = await countLegalActs();
    expect(total).toBe(2);
  });

  it("re-upsert idempotente não duplica registos", async () => {
    const act = {
      id: "test-dre-idem",
      type: "Despacho",
      number: "999/2024",
      date: "2024-02-01",
      series: "1",
      issuer: "MEC",
      summary: "Nomeia diretor",
      raw: { id: 99, doc_type: "Despacho" },
    };
    await upsertLegalActs([act]);
    await upsertLegalActs([{ ...act, summary: "Nomeia diretor (atualizado)" }]);
    const total = await countLegalActs();
    expect(total).toBe(1);
    // Verifica que summary foi atualizado
    const row = await getLegalAct("test-dre-idem");
    expect(row?.summary).toBe("Nomeia diretor (atualizado)");
  });

  it("getLegalAct devolve todos os campos", async () => {
    await upsertLegalActs([
      {
        id: "test-dre-get",
        eli: "/eli/lei/1/2024/01/05/p/dre",
        type: "Lei",
        number: "1/2024",
        date: "2024-01-05",
        series: "1",
        issuer: "Assembleia da República",
        summary: "Lei sobre transparência",
        fullText: "Artigo 1.º ...",
        url: "https://example.com/lei1",
        raw: { id: 3, doc_type: "Lei", notes: "Lei sobre transparência" },
      },
    ]);
    const row = await getLegalAct("test-dre-get");
    expect(row).not.toBeNull();
    expect(row?.type).toBe("Lei");
    expect(row?.number).toBe("1/2024");
    expect(row?.date).toBe("2024-01-05");
    expect(row?.eli).toBe("/eli/lei/1/2024/01/05/p/dre");
    expect(row?.issuer).toBe("Assembleia da República");
    expect(row?.fullText).toBe("Artigo 1.º ...");
    expect(row?.raw).toMatchObject({ doc_type: "Lei" });
  });

  it("getLegalAct devolve null para id inexistente", async () => {
    const row = await getLegalAct("nao-existe");
    expect(row).toBeNull();
  });
});
