import { test, expect } from "bun:test";
import { annotationFor } from "../../../src/ask/sql/annotations";

test("annotationFor devolve descrição e colunas categóricas de contracts", () => {
  const a = annotationFor("contracts");
  expect(a?.description).toBeTruthy();
  expect(a?.categorical).toContain("procedure_type");
});

test("annotationFor devolve undefined para tabela desconhecida", () => {
  expect(annotationFor("nao_existe")).toBeUndefined();
});
