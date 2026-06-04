import { describe, it, expect } from "bun:test";
import { mapDreAct, isRelevantAct } from "../src/sources/dre/parse";
import samples from "./fixtures/dre-sample.json";

describe("mapDreAct", () => {
  it("mapeia despacho de nomeação (sample 0)", () => {
    const act = mapDreAct(samples[0] as any);
    expect(act.id).toBe("20240102@s1");               // usa dre_key como id
    expect(act.type).toBe("Despacho");
    expect(act.number).toBe("15/2024");
    expect(act.date).toBe("2024-01-02");
    expect(act.series).toBe("1");
    // emiting_body é array → issuer junta com '; '
    expect(act.issuer).toContain("Ministério da Saúde");
    expect(act.summary).toBe(samples[0].notes);
    // sem texto integral neste sample (text = null)
    expect(act.fullText).toBeNull();
    expect(act.url).toMatch(/diariodarepublica/);
    // raw preserva o payload original
    expect(act.raw).toMatchObject({ id: 4821336, doc_type: "Despacho" });
  });

  it("mapeia despacho de exoneração com texto integral (sample 1)", () => {
    const act = mapDreAct(samples[1] as any);
    expect(act.id).toBe("20240103@s1-exon");
    expect(act.type).toBe("Despacho");
    expect(act.date).toBe("2024-01-03");
    expect(act.fullText).toBeTruthy();
    expect(act.fullText).toContain("exonera");
  });

  it("mapeia aviso de concurso (sample 2)", () => {
    const act = mapDreAct(samples[2] as any);
    expect(act.type).toBe("Aviso");
    expect(act.series).toBe("2");
    expect(act.summary).toContain("concursal");
    expect(act.fullText).toBeTruthy();
  });

  it("id estável: usa dre_key quando disponível", () => {
    const act = mapDreAct(samples[4] as any);
    expect(act.id).toBe("20231215@s1-desp-nomeacao");
  });

  it("id fallback hash quando dre_key ausente", () => {
    const rec = { ...samples[0] } as any;
    delete rec.dre_key;
    const act = mapDreAct(rec);
    // hash determinístico: mesma entrada → mesmo resultado
    const act2 = mapDreAct({ ...rec });
    expect(act.id).toBe(act2.id);
    // começa com "dre-" para ser distinguível
    expect(act.id).toMatch(/^dre-/);
  });

  it("issuer é string mesmo quando emiting_body é string simples", () => {
    const rec = { ...samples[3] as any, emiting_body: "Assembleia da República" };
    const act = mapDreAct(rec);
    expect(act.issuer).toBe("Assembleia da República");
  });
});

describe("isRelevantAct", () => {
  it("nomeação → true", () => {
    expect(isRelevantAct("Despacho", "Nomeia a licenciada Ana Costa para diretora regional")).toBe(true);
  });

  it("exoneração → true", () => {
    expect(isRelevantAct("Despacho", "Exonera, a pedido, o diretor-geral dos assuntos fiscais")).toBe(true);
  });

  it("concurso público → true", () => {
    expect(isRelevantAct("Aviso", "Procedimento concursal para provimento de 5 vagas")).toBe(true);
  });

  it("despacho sem palavras-chave de nomeação mas tipo Despacho → true", () => {
    // Despachos são sempre relevantes mesmo sem keyword
    expect(isRelevantAct("Despacho", "Aprova o regulamento interno dos serviços")).toBe(true);
  });

  it("legislação geral (Lei) sem palavras-chave → false", () => {
    expect(isRelevantAct("Lei", "Altera o regime de financiamento dos transportes")).toBe(false);
  });

  it("deliberação de câmara municipal de obras → false", () => {
    expect(isRelevantAct("Deliberação", "Aprovação do plano de obras de requalificação urbana")).toBe(false);
  });

  it("sumário com 'designa' (sinónimo de nomeia) → true", () => {
    expect(isRelevantAct("Portaria", "Designa representante no conselho de administração")).toBe(true);
  });

  it("aviso de concurso de admissão → true", () => {
    expect(isRelevantAct("Aviso", "Abertura de concurso de admissão para carreira de inspetor")).toBe(true);
  });

  it("portaria com 'nomeação' → true", () => {
    expect(isRelevantAct("Portaria", "Procede à nomeação dos membros da comissão de acompanhamento")).toBe(true);
  });

  it("resolução do CM → false sem keyword", () => {
    expect(isRelevantAct("Resolução do Conselho de Ministros", "Aprova o plano de contingência de ciberdefesa")).toBe(false);
  });
});
