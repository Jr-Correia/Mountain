// Testes de funções puras do Pilar P3 — sem dependência de DB.
// Cobre: classify() (classificação por tema), extractEntidades() (dicionário simples)
// e mapItems() para garantir que os contratos com testes existentes não regridem.

import { test, expect } from "bun:test";
import { classify } from "../src/realtime/sources/news";
import { extractEntidades } from "../src/analysis/news";
import { mapItems } from "../src/realtime/sources/news";

// ---------------------------------------------------------------------------
// classify()
// ---------------------------------------------------------------------------

test("classify: deteta 'corrupção' por keyword 'corrup'", () => {
  const temas = classify("Arguido condenado por corrupção", "fraude em câmara municipal");
  expect(temas).toContain("corrupção");
});

test("classify: deteta 'corrupção' por 'tribunal de contas'", () => {
  expect(classify("Tribunal de Contas suspende contrato", "")).toContain("corrupção");
});

test("classify: deteta 'corrupção' por 'tráfico de influência'", () => {
  expect(classify("Caso de tráfico de influência investigado", "")).toContain("corrupção");
});

test("classify: deteta 'justiça' por 'arguido'", () => {
  expect(classify("Arguido detido na operação", "buscas domiciliárias")).toContain("justiça");
});

test("classify: deteta 'justiça' por 'DCIAP'", () => {
  expect(classify("DCIAP abre investigação", "")).toContain("justiça");
});

test("classify: deteta 'incêndio' por 'chamas'", () => {
  expect(classify("Chamas atingem floresta do Algarve", "bombeiros no local")).toContain("incêndio");
});

test("classify: deteta 'incêndio' por 'área ardida'", () => {
  expect(classify("Área ardida já ultrapassa 5000 hectares", "")).toContain("incêndio");
});

test("classify: deteta 'sismo' por 'magnitude'", () => {
  expect(classify("Sismo de magnitude 4.1 sentido em Lisboa", "")).toContain("sismo");
});

test("classify: deteta 'cheia' por 'inundação'", () => {
  expect(classify("Inundação afeta várias famílias no Porto", "")).toContain("cheia");
});

test("classify: deteta 'cheia' por 'aluvião'", () => {
  expect(classify("Aluvião destrói estrada na Madeira", "")).toContain("cheia");
});

test("classify: deteta 'política' por 'parlamento'", () => {
  expect(classify("Debate no parlamento sobre orçamento", "")).toContain("política");
});

test("classify: deteta 'política' por 'primeiro-ministro'", () => {
  expect(classify("Primeiro-ministro anuncia medidas", "")).toContain("política");
});

test("classify: deteta 'economia' por 'défice'", () => {
  expect(classify("Défice público desce abaixo de 2%", "")).toContain("economia");
});

test("classify: deteta 'economia' por 'fundos europeus'", () => {
  expect(classify("Fundos europeus financiam projetos de habitação", "")).toContain("economia");
});

test("classify: devolve múltiplos temas quando aplicável", () => {
  const temas = classify("Governo investigado por corrupção no tribunal de contas", "ministério público envolve MP");
  expect(temas).toContain("corrupção");
  expect(temas).toContain("política");
  expect(temas.length).toBeGreaterThanOrEqual(2);
});

test("classify: devolve array vazio para texto sem keywords", () => {
  expect(classify("Bom tempo esperado para o fim de semana", "")).toEqual([]);
});

test("classify: case-insensitive (maiúsculas no texto)", () => {
  // as keywords são lowercase; o texto é convertido para lowercase internamente
  expect(classify("CORRUPÇÃO descoberta em câmara", "")).toContain("corrupção");
});

// ---------------------------------------------------------------------------
// extractEntidades()
// ---------------------------------------------------------------------------

test("extractEntidades: encontra 'TAP' e 'Governo'", () => {
  const ents = extractEntidades("O Governo autorizou apoio à TAP com fundos públicos");
  expect(ents).toContain("TAP");
  expect(ents).toContain("Governo");
});

test("extractEntidades: encontra 'Tribunal de Contas'", () => {
  expect(extractEntidades("Tribunal de Contas recusa visto")).toContain("Tribunal de Contas");
});

test("extractEntidades: devolve array vazio quando nenhuma entidade encontrada", () => {
  expect(extractEntidades("O tempo estava bom ontem à tarde")).toEqual([]);
});

test("extractEntidades: não duplica entidades se aparecem mais do que uma vez", () => {
  const ents = extractEntidades("TAP e TAP novamente em destaque");
  expect(ents.filter((e) => e === "TAP").length).toBe(1);
});

// ---------------------------------------------------------------------------
// mapItems() — garante retrocompatibilidade com testes existentes em signals-extra
// ---------------------------------------------------------------------------

test("mapItems: notícia de corrupção → type='alerta-corrupção', severity='laranja'", () => {
  const ev = mapItems(
    [{ title: "Tribunal de Contas chumba ajuste direto por suspeita de corrupção", link: "http://x/1", pubDate: "Mon, 02 Jun 2026 10:00:00 +0000", description: "caso de fraude" }],
    { name: "RTP", source: "rtp.pt" },
  );
  expect(ev[0].type).toBe("alerta-corrupção");
  expect(ev[0].severity).toBe("laranja");
});

test("mapItems: notícia normal → type='notícia', severity=null", () => {
  const ev = mapItems(
    [{ title: "Bom tempo no fim de semana", link: "http://x/2", pubDate: "", description: "sol e calor" }],
    { name: "RTP", source: "rtp.pt" },
  );
  expect(ev[0].type).toBe("notícia");
  expect(ev[0].severity).toBeNull();
});

test("mapItems: raw inclui campo 'temas' com array", () => {
  const ev = mapItems(
    [{ title: "Sismo de magnitude 3.2 sentido nos Açores", link: "http://x/3", pubDate: "", description: "" }],
    { name: "Observador", source: "observador.pt" },
  );
  const raw = ev[0].raw as any;
  expect(Array.isArray(raw.temas)).toBe(true);
  expect(raw.temas).toContain("sismo");
});

test("mapItems: notícia sem pubDate válido → occurredAt=null", () => {
  const ev = mapItems(
    [{ title: "Título qualquer", link: "http://x/4", pubDate: "data inválida", description: "" }],
    { name: "TSF", source: "tsf.pt" },
  );
  expect(ev[0].occurredAt).toBeNull();
});

test("mapItems: itens sem título são filtrados", () => {
  const ev = mapItems(
    [{ title: "", link: "http://x/5", pubDate: "", description: "sem título" }],
    { name: "RTP", source: "rtp.pt" },
  );
  expect(ev).toHaveLength(0);
});
