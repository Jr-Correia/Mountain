/**
 * Testes de round-trip para o repositório ine_catalog.
 * Requer ligação à base de dados de teste.
 */

import { beforeEach, describe, expect, it } from "bun:test";
import { sql } from "../src/db/client";
import {
  countCatalogPending,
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

// ── sharding (drenagem paralela) ────────────────────────────────────────────

/** Gera N entradas mínimas (varcds distintos) para testar a partição por shard. */
function shardEntries(n: number) {
  return Array.from({ length: n }, (_, idx) => {
    const varcd = `SHARD${String(idx).padStart(3, "0")}`;
    return {
      varcd,
      theme: "Tema-Shard",
      subtheme: null,
      title: `Indicador ${idx}`,
      geoLevel: null,
      periodicity: null,
      lastPeriod: null,
      updatedDate: null,
      jsonDatasetUrl: null,
      raw: { varcd },
    };
  });
}

describe("selectCatalogForIngest — shard", () => {
  it("as 3 partições {k:3,i:0/1/2} são disjuntas e a união cobre todos os varcd", async () => {
    const entries = shardEntries(9);
    await upsertIneCatalog(entries);
    const allVarcds = new Set(entries.map((e) => e.varcd));

    const s0 = await selectCatalogForIngest({ limit: 1000, shard: { k: 3, i: 0 } });
    const s1 = await selectCatalogForIngest({ limit: 1000, shard: { k: 3, i: 1 } });
    const s2 = await selectCatalogForIngest({ limit: 1000, shard: { k: 3, i: 2 } });

    const set0 = new Set(s0.map((r) => r.varcd));
    const set1 = new Set(s1.map((r) => r.varcd));
    const set2 = new Set(s2.map((r) => r.varcd));

    // Pairwise disjoint: nenhuma interseção entre os três conjuntos.
    for (const v of set0) {
      expect(set1.has(v)).toBe(false);
      expect(set2.has(v)).toBe(false);
    }
    for (const v of set1) {
      expect(set2.has(v)).toBe(false);
    }

    // União == todos os 9 varcds (cobertura completa).
    const union = new Set([...set0, ...set1, ...set2]);
    expect(union.size).toBe(allVarcds.size);
    for (const v of allVarcds) {
      expect(union.has(v)).toBe(true);
    }

    // Soma das contagens == total (corolário de disjunto + completo).
    expect(set0.size + set1.size + set2.size).toBe(9);
  });

  it("o shard combina com o filtro de pendentes (markCatalogIngested remove a entrada)", async () => {
    const entries = shardEntries(9);
    await upsertIneCatalog(entries);

    // Descobrir a que shard pertence SHARD000 e marcá-lo ingerido.
    const before = await selectCatalogForIngest({ limit: 1000, shard: { k: 3, i: 0 } });
    const target = before.find((r) => r.varcd === "SHARD000");
    if (target) {
      await markCatalogIngested("SHARD000", 5);
      const after = await selectCatalogForIngest({ limit: 1000, shard: { k: 3, i: 0 } });
      expect(after.some((r) => r.varcd === "SHARD000")).toBe(false);
    }
  });
});

describe("countCatalogPending", () => {
  it("conta todos os pendentes sem filtros", async () => {
    await upsertIneCatalog(ENTRIES);
    expect(await countCatalogPending()).toBe(3);
  });

  it("desconta os já ingeridos", async () => {
    await upsertIneCatalog(ENTRIES);
    await markCatalogIngested("TEST001", 1);
    expect(await countCatalogPending()).toBe(2);
  });

  it("a soma das contagens por shard {k:3} == total de pendentes", async () => {
    const entries = shardEntries(9);
    await upsertIneCatalog(entries);

    const c0 = await countCatalogPending({ shard: { k: 3, i: 0 } });
    const c1 = await countCatalogPending({ shard: { k: 3, i: 1 } });
    const c2 = await countCatalogPending({ shard: { k: 3, i: 2 } });

    expect(c0 + c1 + c2).toBe(9);
  });

  it("filtra por theme", async () => {
    await upsertIneCatalog(ENTRIES);
    expect(await countCatalogPending({ themes: ["Comércio internacional"] })).toBe(1);
  });
});
