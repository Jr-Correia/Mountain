import { test, expect } from "bun:test";
import { render } from "@testing-library/react";
import { VizRenderer } from "../src/components/VizRenderer";

test("VizRenderer network renderiza canvas sem JSON pre", () => {
  const { container } = render(
    <VizRenderer
      viz={{
        kind: "network",
        data: { nodes: [{ id: "Empresa A" }, { id: "Empresa B" }], links: [{ source: "Empresa A", target: "Empresa B" }] },
      }}
    />,
  );
  expect(container.querySelector("canvas")).toBeTruthy();
  expect(container.textContent).not.toContain('"nodes"');
});

test("VizRenderer map com geo buckets usa mapa", () => {
  const { container } = render(
    <VizRenderer
      viz={{
        kind: "map",
        data: [{ geocod: "1106", label: "Lisboa", count: 3, totalScore: 50 }],
      }}
    />,
  );
  expect(container.querySelector("canvas")).toBeTruthy();
});
