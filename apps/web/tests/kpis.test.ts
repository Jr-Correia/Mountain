import { test, expect } from "bun:test";
import { buildKpis, topSignals } from "../src/components/viz/kpis";
import type { IngestStatus, Signal } from "../src/types";

const ingest = { coverage: { byYear: [], total: 2170000, withoutDate: 0 }, entities: { total: 207000, with_nif: 0, authorities: 0, contractors: 0 }, runs: [] } as IngestStatus;
const summary = [{ type: "fracionamento", count: 10, totalValue: 48_000_000_000 }];

test("buildKpis devolve 4 KPIs com valores formatados", () => {
  const k = buildKpis(ingest, summary); // assinatura nova: a contagem de sinais vem do summary.count
  expect(k).toHaveLength(4);
  expect(k.map((x) => x.label)).toEqual(["Contratos", "Valor total", "Entidades", "Sinais"]);
  expect(k[0].value).toContain("2");
  expect(k[3].value).toBe("10"); // soma dos count do summary (fixture: count=10)
});

test("topSignals ordena por score desc e corta em n", () => {
  const sig = (id: string, score: number) => ({ id, score } as Signal);
  const r = topSignals([sig("a", 10), sig("b", 90), sig("c", 50)], 2);
  expect(r.map((s) => s.id)).toEqual(["b", "c"]);
});
