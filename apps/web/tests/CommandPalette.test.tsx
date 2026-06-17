import { test, expect, mock } from "bun:test";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { CommandPalette } from "../src/components/system/CommandPalette";

mock.module("../src/api", () => ({
  globalSearch: mock(() =>
    Promise.resolve({
      entities: [{ id: "nif1", nif: "500697256", name: "ACME Lda", numContracts: 12 }],
      contracts: [],
    }),
  ),
}));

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
    </MemoryRouter>,
  );
}

test("filtra ações com query curta (<2 chars)", () => {
  setup();
  const input = screen.getByLabelText("Pesquisar ou saltar para");
  fireEvent.change(input, { target: { value: "3" } });
  expect(screen.getByText("Ir para Rede 3D")).toBeDefined();
  expect(screen.queryByText("Ir para Entidades")).toBeNull();
});

test("query ≥2 chars activa pesquisa global", async () => {
  setup();
  const input = screen.getByLabelText("Pesquisar ou saltar para");
  fireEvent.change(input, { target: { value: "500697256" } });
  await waitFor(() => expect(screen.getByText("ACME Lda")).toBeDefined());
  expect(screen.getByText(/500697256/)).toBeDefined();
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
    </MemoryRouter>,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
});
