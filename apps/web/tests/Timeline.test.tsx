import { test, expect } from "bun:test";
import { render, screen } from "@testing-library/react";
import { Timeline } from "../src/components/system/Timeline";

test("rende uma barra por ano com o ano no eixo", () => {
  render(<Timeline buckets={[{ year: 2022, count: 2, value: 150 }, { year: 2023, count: 0, value: 0 }, { year: 2024, count: 1, value: 200 }]} />);
  expect(screen.getByText("2022")).toBeDefined();
  expect(screen.getByText("2024")).toBeDefined();
});

test("buckets vazio mostra aviso", () => {
  render(<Timeline buckets={[]} />);
  expect(screen.getByText(/Sem datas/i)).toBeDefined();
});
