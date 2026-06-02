import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { DataTable, type Column } from "../src/components/system/DataTable";

interface Row { name: string; val: number }

test("rende cabeçalhos, células e render() personalizado", () => {
  const columns: Column<Row>[] = [
    { key: "name", label: "Nome" },
    { key: "val", label: "Valor", align: "right", render: (r) => `${r.val}€` },
  ];
  const rows: Row[] = [{ name: "ACME", val: 50000 }];
  render(<DataTable columns={columns} rows={rows} keyField="name" />);
  expect(screen.getByText("Nome")).toBeDefined();
  expect(screen.getByText("Valor")).toBeDefined();
  expect(screen.getByText("ACME")).toBeDefined();
  expect(screen.getByText("50000€")).toBeDefined();
});
