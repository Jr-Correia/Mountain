import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Module } from "../src/components/system/Module";

test("rende o título, as ações e o conteúdo", () => {
  render(
    <Module title="Alertas" actions={<button>filtrar</button>}>
      <p>conteúdo do módulo</p>
    </Module>
  );
  expect(screen.getByText("Alertas")).toBeDefined();
  expect(screen.getByText("filtrar")).toBeDefined();
  expect(screen.getByText("conteúdo do módulo")).toBeDefined();
});
