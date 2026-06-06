import { test, expect } from "bun:test";
import { render } from "@testing-library/react";
import { AnswerPanel, resizeHeightFromMessage } from "../src/components/AnswerPanel";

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

const win = {} as Window;
test("resizeHeightFromMessage: aceita só do iframe certo, clampa altura", () => {
  expect(resizeHeightFromMessage({ source: win, data: { type: "mtn-resize", height: 500 } } as any, win)).toBe(508);
  expect(resizeHeightFromMessage({ source: {}, data: { type: "mtn-resize", height: 500 } } as any, win)).toBeNull();       // source errado
  expect(resizeHeightFromMessage({ source: win, data: { type: "outro", height: 500 } } as any, win)).toBeNull();          // tipo errado
  expect(resizeHeightFromMessage({ source: win, data: { type: "mtn-resize", height: NaN } } as any, win)).toBeNull();     // não numérico
  expect(resizeHeightFromMessage({ source: win, data: { type: "mtn-resize", height: 99999 } } as any, win)).toBe(2000);   // clampa máx
  expect(resizeHeightFromMessage({ source: win, data: { type: "mtn-resize", height: 10 } } as any, win)).toBe(120);       // clampa mín
});
