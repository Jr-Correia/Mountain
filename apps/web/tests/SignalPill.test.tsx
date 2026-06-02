import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { SignalPill } from "../src/components/system/SignalPill";

test("mostra o rótulo e marca a severidade", () => {
  const { container } = render(<SignalPill severity="alto" label="Fracionamento" />);
  expect(screen.getByText("Fracionamento")).toBeDefined();
  expect(container.querySelector('[data-severity="alto"]')).not.toBeNull();
});

test("severidade média usa o atributo correto", () => {
  const { container } = render(<SignalPill severity="medio" label="Captura" />);
  expect(container.querySelector('[data-severity="medio"]')).not.toBeNull();
});
