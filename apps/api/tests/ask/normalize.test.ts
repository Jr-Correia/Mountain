import { test, expect } from "bun:test";
import { normalizeQuestion } from "../../src/ask/normalize";

test("normaliza espaços, acentos, maiúsculas e pontuação", () => {
  expect(normalizeQuestion("  Gasto  em  SAÚDE? ")).toBe("gasto em saude");
  expect(normalizeQuestion("Greves,  por governo!!")).toBe("greves por governo");
});

test("perguntas equivalentes colapsam na mesma chave", () => {
  expect(normalizeQuestion("Quem governava em 2017?"))
    .toBe(normalizeQuestion("quem  governava em 2017"));
});
