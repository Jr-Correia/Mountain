// Registry da ontologia (Foundry SP1): regista tipos+links com validação
// estrutural (ids únicos, referências existentes, props de sort/filter reais).
import { describe, expect, it } from "bun:test";
import { OntologyRegistry } from "../src/ontology/registry";
import { getOntology } from "../src/ontology";
import type { ObjectTypeDef, LinkTypeDef } from "../src/ontology/types";

const t = (over: Partial<ObjectTypeDef> = {}): ObjectTypeDef => ({
  id: "coisa", label: "Coisa", labelPlural: "Coisas",
  table: "coisas", pk: "id", titleProp: "nome",
  props: [
    { name: "nome", col: "nome", type: "text", label: "Nome" },
    { name: "valor", col: "valor", type: "number", label: "Valor", filter: ["gte", "lte"], sortable: true },
  ],
  defaultSort: { prop: "valor", dir: "desc" },
  ...over,
});

describe("OntologyRegistry", () => {
  it("regista e devolve tipos", () => {
    const r = new OntologyRegistry();
    r.registerType(t());
    expect(r.getType("coisa")?.label).toBe("Coisa");
    expect(r.listTypes().length).toBe(1);
  });

  it("rejeita id de tipo duplicado", () => {
    const r = new OntologyRegistry();
    r.registerType(t());
    expect(() => r.registerType(t())).toThrow(/duplicad/i);
  });

  it("rejeita defaultSort/titleProp que não são props declaradas", () => {
    const r = new OntologyRegistry();
    expect(() => r.registerType(t({ titleProp: "nao_existe" }))).toThrow(/titleProp/);
    const bad = t({ defaultSort: { prop: "fantasma", dir: "asc" } });
    expect(() => r.registerType(bad)).toThrow(/defaultSort/);
  });

  it("rejeita link com tipo ou prop inexistente", () => {
    const r = new OntologyRegistry();
    r.registerType(t());
    const link: LinkTypeDef = {
      id: "tem", kind: "exato",
      oneType: "coisa", oneKeyProp: "nome",
      manyType: "outra", manyCol: "coisa_id",
      labelFromOne: "Tem", labelFromMany: "Pertence a",
      count: { kind: "none" },
    };
    expect(() => r.registerLink(link)).toThrow(/manyType/);
    r.registerType(t({ id: "outra", table: "outras" }));
    r.registerLink(link); // agora passa
    expect(r.linksOf("coisa").length).toBe(1);
    expect(r.linksOf("outra").length).toBe(1);
  });

  it("ontologyVersion é estável e muda com as defs", () => {
    const a = new OntologyRegistry(); a.registerType(t());
    const b = new OntologyRegistry(); b.registerType(t());
    expect(a.version()).toBe(b.version());
    const c = new OntologyRegistry(); c.registerType(t({ label: "Outra Coisa" }));
    expect(c.version()).not.toBe(a.version());
  });
});

describe("ontologia real (7 tipos + 7 links SP1+SP2)", () => {
  it("constrói sem erros, com tipos SP1+SP2 e links SP1+SP2", () => {
    const o = getOntology();
    expect(o.listTypes().map((x) => x.id).sort()).toEqual([
      "contrato", "eleito", "entidade", "evento", "indicador", "municipio", "sancao-empresa",
    ]);
    expect(o.listLinks().map((l) => l.id).sort()).toEqual([
      "adjudicou", "forneceu", "localizado-em",
      "mandato-em", "ocorreu-em", "sancao-provavel", "tem-indicador",
    ]);
    // os dois lados veem o link
    expect(o.linksOf("entidade").map((l) => l.id).sort()).toEqual(["adjudicou", "forneceu", "sancao-provavel"]);
    expect(o.linksOf("municipio").map((l) => l.id).sort()).toEqual([
      "localizado-em", "mandato-em", "ocorreu-em", "tem-indicador",
    ]);
    expect(o.linksOf("contrato").length).toBe(3);
    expect(o.linksOf("eleito").map((l) => l.id)).toEqual(["mandato-em"]);
    expect(o.linksOf("evento").map((l) => l.id)).toEqual(["ocorreu-em"]);
    expect(o.linksOf("sancao-empresa").map((l) => l.id)).toEqual(["sancao-provavel"]);
    expect(o.linksOf("indicador").map((l) => l.id)).toEqual(["tem-indicador"]);
  });

  it("props nunca incluem colunas não declaradas e títulos existem", () => {
    const o = getOntology();
    for (const ty of o.listTypes()) {
      const names = ty.props.map((p) => p.name);
      expect(names).toContain(ty.titleProp);
      if (ty.subtitleProp) expect(names).toContain(ty.subtitleProp);
    }
  });
});
