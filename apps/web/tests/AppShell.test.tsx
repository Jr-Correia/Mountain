import { test, expect } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppShell } from "../src/components/system/AppShell";

function renderShell() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <AppShell>
        <div>conteúdo-x</div>
      </AppShell>
    </MemoryRouter>
  );
}

test("rende o rail e o conteúdo da rota", () => {
  renderShell();
  expect(screen.getByText("conteúdo-x")).toBeDefined();
  expect(screen.getByRole("navigation", { name: /Navegação principal/i })).toBeDefined();
});

test("a paleta está fechada por defeito", () => {
  renderShell();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("⌘K abre a paleta de comandos", () => {
  renderShell();
  fireEvent.keyDown(document.body, { key: "k", metaKey: true });
  expect(screen.getByRole("dialog", { name: /Paleta de comandos/i })).toBeDefined();
});
