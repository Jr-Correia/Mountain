import { test, expect, beforeEach } from "bun:test";
import { resetContracts } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/signals-sample.json";
import { getGraph } from "../src/analysis/graph";

beforeEach(async () => {
  await resetContracts();
  await upsertContracts(sample.map(parseBaseContract));
});

test("getGraph constrói nós de entidade e empresa", async () => {
  const g = await getGraph();
  const beta = g.nodes.find((n) => n.label.includes("Beta"));
  const vv = g.nodes.find((n) => n.label.includes("Vale Verde"));
  expect(beta?.type).toBe("empresa");
  expect(vv?.type).toBe("entidade");
  expect(beta?.flagged).toBe(true);
});

test("getGraph marca a ligação suspeita Vale Verde ↔ Beta", async () => {
  const g = await getGraph();
  const flaggedLink = g.links.find((l) => l.flagged);
  expect(flaggedLink).toBeDefined();
  expect(g.links.length).toBeGreaterThanOrEqual(3);
});
