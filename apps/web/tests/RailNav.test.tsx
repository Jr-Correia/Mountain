import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RailNav } from "../src/components/system/RailNav";
import { RAIL_GROUPS } from "../src/components/system/rail";

test("rende todos os itens de navegação", () => {
  render(
    <MemoryRouter initialEntries={["/"]}>
      <RailNav />
    </MemoryRouter>
  );
  const total = RAIL_GROUPS.reduce((n, g) => n + g.items.length, 0);
  expect(total).toBe(13);
  expect(screen.getByRole("link", { name: /Rede 3D/i })).toBeDefined();
  expect(screen.getByRole("link", { name: /Entidades/i })).toBeDefined();
});

test("marca a rota ativa com aria-current", () => {
  render(
    <MemoryRouter initialEntries={["/rede"]}>
      <RailNav />
    </MemoryRouter>
  );
  expect(screen.getByRole("link", { name: /Rede 3D/i }).getAttribute("aria-current")).toBe("page");
});
