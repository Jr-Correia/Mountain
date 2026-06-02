import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { StatusLED } from "../src/components/system/StatusLED";

test("expõe estado via aria-label legível", () => {
  render(<StatusLED state="ok" label="API" />);
  expect(screen.getByLabelText("API: operacional")).toBeDefined();
});

test("estado de erro reflete-se no aria-label e data-state", () => {
  const { container } = render(<StatusLED state="error" label="Cache" />);
  expect(screen.getByLabelText("Cache: erro")).toBeDefined();
  expect(container.querySelector('[data-state="error"]')).not.toBeNull();
});
