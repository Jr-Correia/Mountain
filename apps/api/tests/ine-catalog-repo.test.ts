/**
 * Testes de round-trip para o repositório ine_catalog.
 * Requer ligação à base de dados de teste.
 */

import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { sql } from "../src/db/client";
import {
  markCatalogIngested,
  selectCatalogForIngest,
  upsertIneCatalog,
} from "../src/repo/ine-catalog";
import { resetIneCatalog } from "./helpers/db";

// ── fixture ───────────────────────────────────────────────────────────────────

const ENTRIES = [
  {
    varcd: "TEST001",
    theme: "Agricultura, floresta e pescas",
    subtheme: "Produção vegetal",
    title: "Árvores de fruto (N.º)",
    geoLevel: "NUTS II",
    periodicity: "Anual",
    lastPeriod: "S7A2025",
    updatedDate: "2025-10-28",
    jsonDatasetUrl:
      "https://www.ine.pt/ine/json_indicador/pindica.jsp?op=2&varcd=TEST001&lang=PT",
    raw: { varcd: "TEST001", title: "Árvores de fruto (N.º)" },
  },
  {
    varcd: "TEST002",
    theme: "Comércio internacional",
    subtheme: "Comércio intra-UE",
    title: "Empresas importadoras (€)",
    geoLevel: "Portugal",
    periodicity: "Anual",
    lastPeriod: "S7A2024",
    updatedDate: "2026-05-29",
    jsonDatasetUrl:
      "https://www.ine.pt/ine/json_indicador/pindica.jsp?op=2&varcd=TEST002&lang=PT",
    raw: { varcd: "TEST002", title: "Empresas importadoras (€)" },
  },
  {
    varcd: "TEST003",
    theme: "Agricultura, floresta e pescas",
    subtheme: "Balanços",
    title: "Consumo de carne (kg/hab.)",
    geoLevel: "Portugal",
    periodicity: "Anual",
    lastPeriod: "S7A2025",
    updatedDate: "2026-05-23",
    jsonDatasetUrl: null,
    raw: { varcd: "TEST003" },
  },
];

afterAll(async () => {
  await sql.end();
});

beforeEach(async () => {
  await resetIneCatalog();
});

describe("upsertIneCatalog", () => {
  it("insere e devolve a contagem correcta", async () => {
    const n = await upsertIneCatalog(ENTRIES);
    expect(n).toBe(3);
  });

  it("re-upsert actualiza metadados mas preserva values_ingested_at", async () => {
    await upsertIneCatalog(ENTRIES);

    // Marcar TEST001 como ingerido
    await markCatalogIngested("TEST001", 42);

    // Re-upsert com título diferente
    const modified = ENTRIES.map((e) =>
      e.varcd === "TEST001" ? { ...e, title: "Título novo" } : e,
    );
    await upsertIneCatalog(modified);

    // values_ingested_at deve ser preservado
    const [row] = await sql`
      SELECT title, values_ingested_at, value_count
      FROM ine_catalog WHERE varcd = 'TEST001'
    `;
    expect(row.title).toBe("Título novo");
    expect(row.values_ingested_at).not.toBeNull();
    expect(row.value_count).toBe(42);
  });
});

describe("selectCatalogForIngest", () => {
  it("devolve só entradas pendentes (values_ingested_at IS NULL)", async () => {
    await upsertIneCatalog(ENTRIES);
    const pending = await selectCatalogForIngest({ limit: 100 });
    expect(pending.length).toBe(3);
  });

  it("após markCatalogIngested deixa de aparecer nos pendentes", async () => {
    await upsertIneCatalog(ENTRIES);
    await markCatalogIngested("TEST001", 10);
    const pending = await selectCatalogForIngest({ limit: 100 });
    expect(pending.length).toBe(2);
    expect(pending.some((e) => e.varcd === "TEST001")).toBe(false);
  });

  it("filtra por theme(s)", async () => {
    await upsertIneCatalog(ENTRIES);
    const pending = await selectCatalogForIngest({
      themes: ["Comércio internacional"],
      limit: 100,
    });
    expect(pending.length).toBe(1);
    expect(pending[0]!.varcd).toBe("TEST002");
  });

  it("respeita o limit", async () => {
    await upsertIneCatalog(ENTRIES);
    const pending = await selectCatalogForIngest({ limit: 1 });
    expect(pending.length).toBe(1);
  });
});

describe("markCatalogIngested", () => {
  it("actualiza value_count e values_ingested_at", async () => {
    await upsertIneCatalog(ENTRIES);
    await markCatalogIngested("TEST002", 999);
    const [row] = await sql`
      SELECT value_count, values_ingested_at FROM ine_catalog WHERE varcd = 'TEST002'
    `;
    expect(row.value_count).toBe(999);
    expect(row.values_ingested_at).not.toBeNull();
  });
});
