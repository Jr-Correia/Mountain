import { test, expect } from "bun:test";
import { render } from "@testing-library/react";
import { AnswerPanel } from "../src/components/AnswerPanel";

const base = {
  question: "q",
  narrative: "n",
  capabilityId: "consulta_livre",
  summary: { rows: [] },
  sources: [],
  viz: { kind: "kpi", data: { total: 1 } },
} as any;

test("iframe da apresentação é sandbox='allow-scripts' SEM allow-same-origin", () => {
  const { container } = render(
    <AnswerPanel result={{ ...base, presentation: { html: "<div>x</div>" } }} />,
  );
  const iframe = container.querySelector("iframe");
  expect(iframe).not.toBeNull();
  expect(iframe!.getAttribute("sandbox")).toBe("allow-scripts");
  expect(iframe!.getAttribute("sandbox")).not.toContain("allow-same-origin");
});

test("sem iframe quando não há presentation", () => {
  const { container } = render(<AnswerPanel result={base} />);
  expect(container.querySelector("iframe")).toBeNull();
});
