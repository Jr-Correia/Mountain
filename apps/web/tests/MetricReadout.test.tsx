import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MetricReadout } from "../src/components/system/MetricReadout";

test("mostra label, valor e hint", () => {
  render(<MetricReadout label="Contratos" value="2.17M" hint="2008–2026" />);
  expect(screen.getByText("Contratos")).toBeDefined();
  expect(screen.getByText("2.17M")).toBeDefined();
  expect(screen.getByText("2008–2026")).toBeDefined();
});

test("hint é opcional", () => {
  render(<MetricReadout label="Entidades" value="207k" />);
  expect(screen.getByText("207k")).toBeDefined();
});
