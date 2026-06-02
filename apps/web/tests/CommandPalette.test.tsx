import { test, expect } from "bun:test";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { CommandPalette } from "../src/components/system/CommandPalette";

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="path">{loc.pathname}</div>;
}

function setup() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <CommandPalette open onClose={() => {}} />
              <LocationProbe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>
  );
}

test("filtra ações ao escrever", () => {
  setup();
  const input = screen.getByLabelText("Pesquisar ou saltar para");
  fireEvent.change(input, { target: { value: "rede" } });
  expect(screen.getByText("Ir para Rede 3D")).toBeDefined();
  expect(screen.queryByText("Ir para Entidades")).toBeNull();
});

test("clicar numa ação navega", () => {
  setup();
  fireEvent.click(screen.getByText("Ir para Rede 3D"));
  expect(screen.getByTestId("path").textContent).toBe("/rede");
});

test("não rende nada quando fechado", () => {
  render(
    <MemoryRouter>
      <CommandPalette open={false} onClose={() => {}} />
    </MemoryRouter>
  );
  expect(screen.queryByRole("dialog")).toBeNull();
});
