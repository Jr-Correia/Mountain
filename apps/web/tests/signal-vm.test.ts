import { test, expect } from "bun:test";
import { signalToRow, signalsByType } from "../src/pages/centro/signal-vm";
import type { Signal } from "../src/types";

const base: Signal = {
  id: "s1", type: "fracionamento", severity: "alto", score: 0.9,
  title: "Possível fracionamento", description: "…",
  authority: "500000000 - Câmara X", contractor: "500111222 - ACME Lda",
  contractCount: 4, totalValue: 12000, contractIds: ["c1"],
};

test("signalToRow: mapeia campos e usa o contractor para a query de /explorar", () => {
  const r = signalToRow(base);
  expect(r.id).toBe("s1");
  expect(r.sev).toBe("alto");
  expect(r.tipo).toBe("Fracionamento");
  expect(r.txt).toBe("Possível fracionamento");
  expect(r.valor).toBe(12000);
  expect(r.entidadeNome).toBe("ACME Lda");
  expect(r.entidade).toBe("contractor=ACME%20Lda");
});

test("signalToRow: sem contractor cai para authority", () => {
  const r = signalToRow({ ...base, contractor: null });
  expect(r.entidadeNome).toBe("Câmara X");
  expect(r.entidade).toBe("authority=C%C3%A2mara%20X");
});

test("signalToRow: sem contractor nem authority deixa entidade indefinida", () => {
  const r = signalToRow({ ...base, contractor: null, authority: null });
  expect(r.entidade).toBeUndefined();
  expect(r.entidadeNome).toBeUndefined();
});

test("signalsByType: conta por tipo, ordena desc, com label", () => {
  const out = signalsByType([
    base,
    { ...base, id: "s2", type: "concentracao" },
    { ...base, id: "s3", type: "concentracao" },
  ]);
  expect(out[0]).toEqual({ type: "concentracao", label: "Concentração", count: 2 });
  expect(out[1]).toEqual({ type: "fracionamento", label: "Fracionamento", count: 1 });
});
