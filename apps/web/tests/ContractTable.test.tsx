import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ContractTable } from "../src/components/ContractTable";

test("rende as linhas dos contratos", () => {
  render(
    <MemoryRouter>
      <ContractTable rows={[{ id: "1", publicationDate: "2024-04-01", procedureType: "Ajuste Direto",
        contractingAuthority: "Município de Exemplo", contractor: "Empresa A", objectDescription: "Manutenção de jardins", valueEur: 75000 }]} />
    </MemoryRouter>
  );
  expect(screen.getByText("Manutenção de jardins")).toBeDefined();
  expect(screen.getByText(/75\s?000/)).toBeDefined();
});
