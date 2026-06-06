// Testes de integração DB para upsertAuditReports.
// Requer ligação a BD (usa a test DB via variáveis de ambiente).

import { describe, it, expect, beforeEach } from "bun:test";
import { upsertAuditReports } from "../src/repo/audits";
import { resetAuditReports } from "./helpers/db";
import { sql } from "../src/db/client";
import type { AuditRecord } from "../src/sources/tribunal-contas/reports";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const RECORD_A: AuditRecord = {
  id: "tc:01-2025",
  title: "Auditoria à Execução da Empreitada de Loteamento Industrial do Alto das Barrancas",
  reportNum: "01/2025",
  date: "2025-05-20",
  entity: "Município de Felgueiras",
  category: "Auditoria",
  summary: null,
  url: "https://www.tcontas.pt/pt-pt/ProdutosTC/Relatorios/RelatoriosAuditoria/Documents/2025/rel001-2025-1s.pdf",
  raw: { h4: "1ª Secção Relatório nº 01/2025-FC de 2025-05-20", info: "Auditoria" },
};

const RECORD_B: AuditRecord = {
  id: "tc:02-2025",
  title: "Auditoria ao contrato de empreitada Complexo Multiusos do Campo das Eiras",
  reportNum: "02/2025",
  date: "2025-06-03",
  entity: "Município de Almodôvar",
  category: "Auditoria",
  summary: null,
  url: "https://www.tcontas.pt/pt-pt/ProdutosTC/Relatorios/RelatoriosAuditoria/Documents/2025/rel002-2025-1s.pdf",
  raw: { h4: "1ª Secção Relatório nº 02/2025-FC de 2025-06-03", info: "Auditoria" },
};

// ── Testes ────────────────────────────────────────────────────────────────────

describe("upsertAuditReports", () => {
  beforeEach(async () => {
    await resetAuditReports();
  });

  it("insere 2 registos e devolve a contagem correta", async () => {
    const count = await upsertAuditReports([RECORD_A, RECORD_B]);
    expect(count).toBe(2);
  });

  it("upsert idempotente: segunda chamada idêntica não duplica e devolve mesma contagem", async () => {
    const first = await upsertAuditReports([RECORD_A, RECORD_B]);
    const second = await upsertAuditReports([RECORD_A, RECORD_B]);
    expect(first).toBe(2);
    expect(second).toBe(2);
    // confirmar que só existem 2 linhas na tabela
    const rows = await sql`SELECT COUNT(*) AS n FROM audit_reports`;
    expect(Number(rows[0].n)).toBe(2);
  });

  it("lê de volta os campos corretos do registo A", async () => {
    await upsertAuditReports([RECORD_A]);
    const rows = await sql`SELECT * FROM audit_reports WHERE id = ${"tc:01-2025"}`;
    expect(rows.length).toBe(1);
    const row = rows[0];
    expect(row.id).toBe("tc:01-2025");
    expect(row.title).toContain("Loteamento");
    expect(row.report_num).toBe("01/2025");
    // date é devolvido como objeto Date pelo postgres.js — verificar via ISO string
    const dateIso = row.date instanceof Date
      ? row.date.toISOString().slice(0, 10)
      : String(row.date).slice(0, 10);
    expect(dateIso).toBe("2025-05-20");
    expect(row.entity).toBe("Município de Felgueiras");
    expect(row.category).toBe("Auditoria");
    expect(row.url).toContain("rel001-2025-1s.pdf");
    expect(row.raw).toBeTruthy();
  });

  it("upsert atualiza campos existentes (ON CONFLICT DO UPDATE)", async () => {
    await upsertAuditReports([RECORD_A]);
    const updated: AuditRecord = {
      ...RECORD_A,
      title: "Título atualizado via re-ingestão",
      summary: "Sumário adicionado",
    };
    const count = await upsertAuditReports([updated]);
    expect(count).toBe(1);
    const rows = await sql`SELECT title, summary FROM audit_reports WHERE id = ${"tc:01-2025"}`;
    expect(rows[0].title).toContain("atualizado");
    expect(rows[0].summary).toBe("Sumário adicionado");
  });

  it("lote vazio devolve 0", async () => {
    const count = await upsertAuditReports([]);
    expect(count).toBe(0);
  });

  it("dedupe dentro do lote: mesmo id repetido conta 1×", async () => {
    const count = await upsertAuditReports([RECORD_A, RECORD_A]);
    expect(count).toBe(1);
    const rows = await sql`SELECT COUNT(*) AS n FROM audit_reports`;
    expect(Number(rows[0].n)).toBe(1);
  });
});
