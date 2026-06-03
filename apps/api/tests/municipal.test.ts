import { test, expect } from "bun:test";
import { normConcelho, concelhoFromAuthority } from "../src/analysis/municipal";

test("normConcelho remove acentos e normaliza", () => {
  expect(normConcelho("Lisboa")).toBe("lisboa");
  expect(normConcelho("Évora")).toBe("evora");
  expect(normConcelho("Vila Nova de Famalicão")).toBe("vila nova de famalicao");
  expect(normConcelho("  Porto  ")).toBe("porto");
  // o nome do INE e o extraído da autoridade têm de normalizar para o MESMO valor
  expect(normConcelho("Tábua")).toBe(normConcelho("TABUA"));
});

test("concelhoFromAuthority extrai o concelho de câmaras", () => {
  expect(concelhoFromAuthority("500051070 - Município de Lisboa")).toBe("Lisboa");
  expect(concelhoFromAuthority("501306099 - Município do Porto")).toBe("Porto");
  expect(concelhoFromAuthority("506663264 - Município de Vila Nova de Famalicão")).toBe("Vila Nova de Famalicão");
  expect(concelhoFromAuthority("Município da Praia da Vitória")).toBe("Praia da Vitória");
});

test("concelhoFromAuthority ignora autoridades não-municipais", () => {
  expect(concelhoFromAuthority("503000000 - Serviços Municipalizados de Sintra")).toBeNull();
  expect(concelhoFromAuthority("500000000 - Comunidade Intermunicipal do Ave")).toBeNull();
  expect(concelhoFromAuthority("510103448 - Unidade Local de Saúde de Coimbra, EPE")).toBeNull();
  expect(concelhoFromAuthority("Hospital de Faro")).toBeNull();
});

test("ponte autoridade↔INE: extrai e normaliza para a mesma chave", () => {
  const fromAuth = normConcelho(concelhoFromAuthority("500051070 - Município de Lisboa")!);
  const fromINE = normConcelho("Lisboa");
  expect(fromAuth).toBe(fromINE);
});
