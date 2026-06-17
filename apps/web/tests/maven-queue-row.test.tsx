import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { QueueItemRow } from "../src/components/maven/QueueItemRow";
import type { QueueItem } from "../src/types";

const sample: QueueItem = {
  id: "q-1",
  kind: "lead",
  score: 82,
  scoreBreakdown: { base: 40, severity: 20, exposure: 10, recency: 5, confidence: 5, kind: 2 },
  severity: "alto",
  title: "Cruzamento OFAC com adjudicatário",
  summary: "Nome coincide com lista de sanções",
  confidenceKind: "provavel",
  payloadKind: "lead:sancao",
  sources: [],
};

test("QueueItemRow renderiza título e score", () => {
  render(<QueueItemRow item={sample} />);
  expect(screen.getByText("Cruzamento OFAC com adjudicatário")).toBeDefined();
  expect(screen.getByText("82")).toBeDefined();
});

test("QueueItemRow mostra chip de confiança", () => {
  render(<QueueItemRow item={sample} />);
  expect(screen.getByText("PROVÁVEL")).toBeDefined();
});
