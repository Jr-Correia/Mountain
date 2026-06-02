import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Header } from "../src/components/Header";

test("mostra o gatilho ⌘K e o conteúdo do slot right", () => {
  render(
    <MemoryRouter>
      <Header right={<span>99 sinais</span>} />
    </MemoryRouter>
  );
  expect(screen.getByText(/Pesquisar ou saltar/i)).toBeDefined();
  expect(screen.getByText("99 sinais")).toBeDefined();
});

test("já não rende a navegação horizontal antiga", () => {
  render(
    <MemoryRouter>
      <Header />
    </MemoryRouter>
  );
  expect(screen.queryByRole("link", { name: "Estratégias" })).toBeNull();
});
