// Testes estruturais dos LinkTypes SP2 (sem DB): kind, countStrategy, coverage.
import { describe, expect, it } from "bun:test";
import { LINKS } from "../src/ontology/links";
import { getOntology } from "../src/ontology";

const SP2_IDS = ["sancao-provavel", "mandato-em", "ocorreu-em", "tem-indicador"] as const;

describe("LINKS SP2 (estrutural)", () => {
  it("quatro links SP2 registados com kind e count mv", () => {
    for (const id of SP2_IDS) {
      const l = LINKS.find((x) => x.id === id);
      expect(l, id).toBeDefined();
      expect(l!.kind).not.toBe("exato");
      expect(l!.count.kind).toBe("mv");
      expect(l!.count.sql).toMatch(/\$1/);
      expect(l!.coverage?.length).toBeGreaterThan(10);
    }
  });

  it("sancao-provavel é provável e referencia mv_lead_sanction", () => {
    const l = LINKS.find((x) => x.id === "sancao-provavel")!;
    expect(l.kind).toBe("provavel");
    expect(l.count.sql).toMatch(/mv_lead_sanction/);
    expect(l.coverage).toMatch(/lead_verdicts/);
    expect(l.oneType).toBe("entidade");
    expect(l.manyType).toBe("sancao-empresa");
  });

  it("mandato-em e ocorreu-em são derivados com reverseCount", () => {
    for (const id of ["mandato-em", "ocorreu-em"] as const) {
      const l = LINKS.find((x) => x.id === id)!;
      expect(l.kind).toBe("derivado");
      expect(l.oneType).toBe("municipio");
      expect(l.reverseCount?.kind).toBe("mv");
      expect(l.count.sql).toMatch(/lower\(/i);
    }
  });

  it("tem-indicador usa region_code_dim (não join directo geocod=region_code)", () => {
    const l = LINKS.find((x) => x.id === "tem-indicador")!;
    expect(l.count.sql).toMatch(/region_code_dim/);
    expect(l.coverage).toMatch(/0,9%/);
    expect(l.count.sql).not.toMatch(/region_code\s*=\s*\$1/);
  });

  it("ontologia singleton inclui os 7 links", () => {
    expect(getOntology().listLinks().length).toBe(7);
  });
});
