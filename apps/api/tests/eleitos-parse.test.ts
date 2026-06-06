/**
 * Testes do parser PURO de Eleitos Locais (sem IO).
 *
 * Fonte:  SGMAI / SIREL — "Registo de Eleitos Locais" (sg.mai.gov.pt).
 *         Os ficheiros publicados são PDF; o conetor converte-os para TEXTO
 *         com layout preservado (`pdftotext -layout -enc UTF-8`). O parser puro
 *         opera sobre esse texto de layout (uma coluna por campo).
 *
 * Fixtures REAIS (head do ficheiro, capturado em 2026-06-05):
 *   - eleitos-jf-sample.txt → ListaPresidentesJF.pdf (Presidentes de Junta de
 *     Freguesia 2025) — cabeçalho "DISTRITO DE X / Concelho de Y", 1 linha/row.
 *   - eleitos-cm-sample.txt → ListaPresidentesCM.pdf (Presidentes de Câmara
 *     Municipal 2025) — cabeçalho "DISTRITO DE X", inclui placeholder "a)" e
 *     linhas-fantasma de coligação (indentadas) que devem ser ignoradas.
 */
import { describe, it, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEleitos } from "../src/sources/eleitos/parse";

const FIX = (name: string) =>
  readFileSync(join(import.meta.dir, "fixtures", name), "utf-8");

const jfText = FIX("eleitos-jf-sample.txt");
const cmText = FIX("eleitos-cm-sample.txt");

describe("parseEleitos — Juntas de Freguesia (fixture real)", () => {
  const rows = parseEleitos(jfText, {
    office: "presidente_junta_freguesia",
    electionType: "autarquicas",
    sourceUrl: "https://www.sg.mai.gov.pt/.../ListaPresidentesJF.pdf",
  });

  it("extrai várias linhas", () => {
    expect(rows.length).toBeGreaterThanOrEqual(18);
  });

  it("a primeira linha é Borralha / Águeda / Aveiro", () => {
    const r = rows[0];
    expect(r.personName).toBe("JORGE DA SILVA MENDES");
    expect(r.parish).toBe("Borralha");
    expect(r.municipality).toBe("ÁGUEDA");
    expect(r.district).toBe("AVEIRO");
    expect(r.party).toBe("PPD/PSD.MPT");
    expect(r.office).toBe("presidente_junta_freguesia");
  });

  it("apanha freguesias de nome composto (União das freguesias …)", () => {
    const uniao = rows.find(
      (r) => r.personName === "RICARDO ANTÓNIO MARTINS FERREIRA",
    );
    expect(uniao).toBeDefined();
    expect(uniao!.parish).toBe("União das freguesias de Recardães e Espinhel");
    expect(uniao!.municipality).toBe("ÁGUEDA");
    expect(uniao!.party).toBe("PPD/PSD.MPT");
  });

  it("muda de concelho ao encontrar novo cabeçalho 'Concelho de'", () => {
    const albergaria = rows.filter((r) => r.municipality === "ALBERGARIA-A-VELHA");
    expect(albergaria.length).toBeGreaterThanOrEqual(2);
    const angeja = albergaria.find((r) => r.parish === "Angeja");
    expect(angeja).toBeDefined();
    expect(angeja!.personName).toBe("HÉLDER ANTÓNIO DE ALMEIDA BRANDÃO");
    expect(angeja!.party).toBe("PPD/PSD.IL");
  });

  it("tolera linha sem força política (party = null)", () => {
    const alquerubim = rows.find((r) => r.parish === "Alquerubim");
    expect(alquerubim).toBeDefined();
    expect(alquerubim!.personName).toBe("JORGE MIGUEL FERREIRA SOUSA");
    expect(alquerubim!.party).toBeNull();
  });

  it("não inclui linhas de cabeçalho/rodapé como dados", () => {
    const names = rows.map((r) => r.personName);
    expect(names).not.toContain("Presidente");
    expect(rows.some((r) => /SIREL|Dados à data|Página/.test(r.parish ?? ""))).toBe(false);
  });

  it("gera id determinístico e estável", () => {
    const rows2 = parseEleitos(jfText, {
      office: "presidente_junta_freguesia",
      electionType: "autarquicas",
      sourceUrl: "https://www.sg.mai.gov.pt/.../ListaPresidentesJF.pdf",
    });
    expect(rows[0].id).toBe(rows2[0].id);
    // ids únicos dentro do lote
    const ids = new Set(rows.map((r) => r.id));
    expect(ids.size).toBe(rows.length);
  });
});

describe("parseEleitos — Câmaras Municipais (fixture real)", () => {
  const rows = parseEleitos(cmText, {
    office: "presidente_camara_municipal",
    electionType: "autarquicas",
    sourceUrl: "https://www.sg.mai.gov.pt/.../ListaPresidentesCM.pdf",
  });

  it("extrai presidentes de câmara do distrito de Aveiro", () => {
    const agueda = rows.find((r) => r.municipality === "ÁGUEDA");
    expect(agueda).toBeDefined();
    expect(agueda!.personName).toBe("JORGE HENRIQUE FERNANDES DE ALMEIDA");
    expect(agueda!.district).toBe("AVEIRO");
    expect(agueda!.office).toBe("presidente_camara_municipal");
    // No formato CM não há freguesia
    expect(agueda!.parish).toBeNull();
  });

  it("apanha o partido na linha do município (CDS-PP para Águeda)", () => {
    const agueda = rows.find((r) => r.municipality === "ÁGUEDA");
    expect(agueda!.party).toBe("CDS-PP");
  });

  it("IGNORA as linhas-fantasma de coligação (indentadas, só partido)", () => {
    // 'PPD/PSD.MPT' aparece sozinho e indentado na linha 4 — não é um row
    const ghost = rows.find((r) => r.municipality === "PPD/PSD.MPT");
    expect(ghost).toBeUndefined();
    // E nenhuma pessoa deve chamar-se como um partido
    expect(rows.some((r) => r.personName === "PPD/PSD.MPT")).toBe(false);
  });

  it("trata 'a)' (informação não comunicada) como sem nome", () => {
    const mealhada = rows.find((r) => r.municipality === "MEALHADA");
    expect(mealhada).toBeDefined();
    expect(mealhada!.personName).toBeNull();
    expect(mealhada!.party).toBeNull();
  });

  it("apanha município sem força política (party = null)", () => {
    const murtosa = rows.find((r) => r.municipality === "MURTOSA");
    expect(murtosa).toBeDefined();
    expect(murtosa!.personName).toBe("JANUÁRIO VIEIRA DA CUNHA");
    expect(murtosa!.party).toBeNull();
  });

  it("não confunde o rodapé 'a) Informação não comunicada…' com um row", () => {
    expect(rows.some((r) => /Informação não comunicada/i.test(r.personName ?? ""))).toBe(false);
  });
});

describe("parseEleitos — robustez", () => {
  it("texto vazio → []", () => {
    expect(parseEleitos("", { office: "x", electionType: "autarquicas", sourceUrl: "u" })).toEqual([]);
  });

  it("texto sem dados úteis → []", () => {
    const out = parseEleitos("apenas\nlixo\nsem colunas", {
      office: "x",
      electionType: "autarquicas",
      sourceUrl: "u",
    });
    expect(out).toEqual([]);
  });
});

// ── BUG 1: partido como nome quando a coluna nome está em branco ──────────────
//
// O PDF (pdftotext -layout) omite a coluna do presidente quando a informação não
// foi comunicada, mas mantém a sigla partidária: o resultado é uma linha com
// apenas dois campos [LUGAR, PARTIDO] em vez de três [LUGAR, NOME, PARTIDO].
// O parser pré-fix atribui fields[1] (que é o partido) a personName — ERRADO.
//
// Padrão real verificado ao vivo:
//   CM: "VIDIGUEIRA  PS"                → personName=null, party='PS'
//   JF: "Achada do Gamo  PS"            → personName=null, party='PS'
//       (nome em branco, só sigla)
//
// Nota: estas fixtures usam separadores de ≥2 espaços tal como o pdftotext produz.

describe("parseEleitos — BUG 1: nome em branco / partido na coluna nome (CM)", () => {
  // Simula um troço de CM onde VIDIGUEIRA não tem nome comunicado, só partido.
  // O campo do nome está omitido (em branco) e o pdftotext colapsa as colunas:
  //   "VIDIGUEIRA  PS"  ← dois campos; sem nome no meio
  const cmBlankNameText = [
    "DISTRITO DE BEJA                                                       SIREL - Sistema de Registo de Eleitos Locais",
    "",
    "                      Município                         Presidente                      Força política",
    "BEJA                  PAULO JORGE FERNANDES ARSÉNIO              PS",
    "VIDIGUEIRA            PS",
    "MOURA                 MIGUEL PAULO ÂNGELO DA SILVA MACHADO       PS",
  ].join("\n");

  const rows = parseEleitos(cmBlankNameText, {
    office: "presidente_camara_municipal",
    electionType: "autarquicas",
    sourceUrl: "https://www.sg.mai.gov.pt/.../ListaPresidentesCM.pdf",
  });

  it("extrai as três linhas do troço CM", () => {
    expect(rows.length).toBe(3);
  });

  it("BEJA: nome e partido corretos", () => {
    const beja = rows.find((r) => r.municipality === "BEJA");
    expect(beja).toBeDefined();
    expect(beja!.personName).toBe("PAULO JORGE FERNANDES ARSÉNIO");
    expect(beja!.party).toBe("PS");
  });

  it("VIDIGUEIRA com nome em branco: personName=null, party='PS' (BUG 1 CM)", () => {
    const vid = rows.find((r) => r.municipality === "VIDIGUEIRA");
    expect(vid).toBeDefined();
    // O partido foi (erradamente) colocado como personName antes do fix.
    // Após o fix: personName deve ser null, party deve ser 'PS'.
    expect(vid!.personName).toBeNull();
    expect(vid!.party).toBe("PS");
  });

  it("MOURA: nome e partido corretos (linha após a problemática não é afetada)", () => {
    const moura = rows.find((r) => r.municipality === "MOURA");
    expect(moura).toBeDefined();
    expect(moura!.personName).toBe("MIGUEL PAULO ÂNGELO DA SILVA MACHADO");
    expect(moura!.party).toBe("PS");
  });
});

describe("parseEleitos — BUG 1: nome em branco / partido na coluna nome (JF)", () => {
  // Simula um troço de JF onde "Achada do Gamo" não tem nome comunicado, só partido.
  // Padrão análogo ao CM mas no formato JF (campos: [FREGUESIA, NOME, PARTIDO]).
  const jfBlankNameText = [
    "DISTRITO DE BEJA          Concelho de SERPA                          SIREL - Sistema de Registo de Eleitos Locais",
    "",
    "                      Freguesia                   Presidente              Força política",
    "Brinches                  LUÍS FILIPE ANTUNES SILVA               PS",
    "Achada do Gamo            PS",
    "Vale de Vargo             MARIA DO CÉU RODRIGUES FALCÃO           PS",
  ].join("\n");

  const rows = parseEleitos(jfBlankNameText, {
    office: "presidente_junta_freguesia",
    electionType: "autarquicas",
    sourceUrl: "https://www.sg.mai.gov.pt/.../ListaPresidentesJF.pdf",
  });

  it("extrai as três linhas do troço JF", () => {
    expect(rows.length).toBe(3);
  });

  it("Brinches: nome e partido corretos", () => {
    const r = rows.find((r) => r.parish === "Brinches");
    expect(r).toBeDefined();
    expect(r!.personName).toBe("LUÍS FILIPE ANTUNES SILVA");
    expect(r!.party).toBe("PS");
  });

  it("Achada do Gamo com nome em branco: personName=null, party='PS' (BUG 1 JF)", () => {
    const r = rows.find((r) => r.parish === "Achada do Gamo");
    expect(r).toBeDefined();
    expect(r!.personName).toBeNull();
    expect(r!.party).toBe("PS");
  });

  it("Vale de Vargo: nome e partido corretos (linha seguinte não é afetada)", () => {
    const r = rows.find((r) => r.parish === "Vale de Vargo");
    expect(r).toBeDefined();
    expect(r!.personName).toBe("MARIA DO CÉU RODRIGUES FALCÃO");
    expect(r!.party).toBe("PS");
  });

  it("nenhum personName é igual a uma sigla de partido conhecida", () => {
    const knownParties = ["PS", "PSD", "AD", "CDS-PP", "BE", "CDU", "IL", "CHEGA", "PAN"];
    for (const row of rows) {
      if (row.personName) {
        expect(knownParties).not.toContain(row.personName);
      }
    }
  });
});

// ── BUG 2: sangramento de nome de pessoa no campo da freguesia ────────────────
//
// O pdftotext -layout às vezes quebra uma linha longa de freguesia entre duas
// linhas físicas. O nome do presidente fica na mesma linha que a continuação da
// freguesia, colado com espaços. Resultado: splitFields coloca o nome do
// presidente dentro de parish, e personName fica nulo ou incorrecto.
//
// Padrão real verificado ao vivo (Braga / Escudeiros e Penso):
//   Linha física: "Uniao das freguesias de Escudeiros e Penso (Santo Estevao e  FERNANDO ALBERTO OLIVEIRA COSTA E SILVA"
//     ↑ parish real = "Uniao das freguesias de Escudeiros e Penso (Santo Estevao e Santo Tirso)"
//     ↑ o fecho ')' aparece na linha seguinte, encabeçada pelo nome do presidente
//
// FIX esperado:
//   - parish deve NÃO conter o fragmento em MAIÚSCULAS do nome
//   - personName deve ser recuperado (ou null — aceitável) mas jamais posto em parish
//   - party é extraído normalmente

describe("parseEleitos — BUG 2: sangramento de nome em campo de freguesia (JF)", () => {
  // Reproduz a quebra de linha real do pdftotext para a freguesia de Escudeiros e
  // Penso no concelho de Braga. O pdftotext -layout produz uma LINHA FÍSICA única
  // onde o nome da freguesia (longo, com parêntesis) e o nome do presidente ficam
  // colados com um único espaço — não há separador de ≥2 espaços entre eles.
  // splitFields não consegue distinguir os dois campos: o nome do presidente sangra
  // para dentro de parish.
  //
  // Padrão real (um único espaço entre o fragmento de freguesia e o nome CAPS):
  //   parish colado: "Uniao das freguesias de Escudeiros e Penso (Santo Estevao e FERNANDO ALBERTO..."
  //   partido logo depois com ≥2 espaços: "   PPD/PSD"
  //
  // Resultado ANTES do fix:
  //   parish    = "Uniao das freguesias de Escudeiros e Penso (Santo Estevao e FERNANDO ALBERTO OLIVEIRA COSTA E SILVA"
  //   personName = "PPD/PSD"   ← ERRADO (partido posto como nome)
  //   party      = null
  //
  // Após o fix:
  //   parish     → sem o fragmento CAPS do nome
  //   personName → recuperado (ou null se impossível) — mas NUNCA lixo no parish
  //   party      → "PPD/PSD" correto
  const jfParishBleedText = [
    "DISTRITO DE BRAGA          Concelho de BRAGA                          SIREL - Sistema de Registo de Eleitos Locais",
    "",
    "                      Freguesia                                              Presidente              Força política",
    "Ferreiros                                     JOÃO CARLOS FERREIRA RODRIGUES              PPD/PSD",
    "Uniao das freguesias de Escudeiros e Penso (Santo Estevao e FERNANDO ALBERTO OLIVEIRA COSTA E SILVA   PPD/PSD",
    "Lomar e Arcos                                 PAULO JORGE CUNHA BARBOSA                   PPD/PSD",
  ].join("\n");

  const rows = parseEleitos(jfParishBleedText, {
    office: "presidente_junta_freguesia",
    electionType: "autarquicas",
    sourceUrl: "https://www.sg.mai.gov.pt/.../ListaPresidentesJF.pdf",
  });

  it("extrai pelo menos 2 linhas (Ferreiros + Lomar)", () => {
    // A linha de Escudeiros/Penso pode ser omitida se a recuperação for impossível,
    // mas Ferreiros e Lomar devem ser correctos.
    expect(rows.length).toBeGreaterThanOrEqual(2);
  });

  it("Ferreiros: nome e partido corretos (linha anterior à problemática)", () => {
    const r = rows.find((r) => r.parish === "Ferreiros");
    expect(r).toBeDefined();
    expect(r!.personName).toBe("JOÃO CARLOS FERREIRA RODRIGUES");
    expect(r!.party).toBe("PPD/PSD");
  });

  it("Lomar e Arcos: nome e partido corretos (linha após a problemática)", () => {
    const r = rows.find((r) => r.parish === "Lomar e Arcos");
    expect(r).toBeDefined();
    expect(r!.personName).toBe("PAULO JORGE CUNHA BARBOSA");
    expect(r!.party).toBe("PPD/PSD");
  });

  it("BUG 2: o campo parish da linha problemática NÃO deve conter fragmento CAPS de nome", () => {
    // Verifica que nenhuma freguesia tem um fragmento CAPS multi-palavra colado ao nome.
    // Um nome em maiúsculas tem a forma "NOME APELIDO …" (≥2 palavras maiúsculas consecutivas).
    const capsNamePattern = /[A-ZÀÁÂÃÉÊÍÓÔÕÚÇ]{2,}\s+[A-ZÀÁÂÃÉÊÍÓÔÕÚÇ]{2,}/;
    for (const row of rows) {
      if (row.parish) {
        expect(capsNamePattern.test(row.parish)).toBe(false);
      }
    }
  });

  it("BUG 2: nenhum personName é uma sigla de partido conhecida", () => {
    const knownParties = ["PS", "PSD", "AD", "CDS-PP", "CDS", "BE", "CDU", "PCP", "PAN", "IL", "CHEGA", "PPD/PSD"];
    for (const row of rows) {
      if (row.personName) {
        expect(knownParties).not.toContain(row.personName);
      }
    }
  });
});
