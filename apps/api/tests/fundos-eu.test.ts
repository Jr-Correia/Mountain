/**
 * Testes TDD para o mapper puro mapEuGrant (fundos-eu/parse.ts).
 * Usa registos reais do fixture eu-grants-sample.json (PRR Entidades).
 *
 * Colunas nativas: cd_entidade, dt_referencia, nif_entidade, ds_entidade,
 *   papel_entidade, atividade_economica, localizacao_sede, valor_contratado,
 *   valor_pago, cd_projeto
 */

import { test, expect, describe } from "bun:test";
import { mapEuGrant, type EuGrantCfg } from "../src/sources/fundos-eu/parse";
import sample from "./fixtures/eu-grants-sample.json";

// Configuração padrão para o dataset PRR Entidades
const PRR_CFG: EuGrantCfg = {
  programme: "PRR",
  fund: "RRF",
  colNif: "nif_entidade",
  colName: "ds_entidade",
  colProject: "cd_projeto",
  colApproved: "valor_contratado",
  colPaid: "valor_pago",
  colMunicipality: "localizacao_sede",
};

// Converte array de rows em objecto com as headers do fixture
function rowToObj(headers: string[], row: (string | number | null)[]): Record<string, unknown> {
  const obj: Record<string, unknown> = {};
  headers.forEach((h, i) => { obj[h] = row[i]; });
  return obj;
}

const [h, r0, r1, r2, r3, r4] = [sample.headers, ...sample.rows];
const row0 = rowToObj(h, r0); // ISS - Beneficiário Intermediário
const row1 = rowToObj(h, r1); // Centro Acolhimento - Beneficiário Final, pago=0
const row2 = rowToObj(h, r2); // IAPMEI - pago=aprovado
const row3 = rowToObj(h, r3); // ACSS Porto
const row4 = rowToObj(h, r4); // ACSS Setúbal (mesmo NIF, projeto diferente)

describe("mapEuGrant — campos básicos", () => {
  test("extrai beneficiaryName correctamente", () => {
    const g = mapEuGrant(row0, PRR_CFG);
    expect(g.beneficiaryName).toBe("INSTITUTO DA SEGURANÇA SOCIAL, I.P.");
  });

  test("extrai beneficiaryNif como string de 9 dígitos", () => {
    const g = mapEuGrant(row0, PRR_CFG);
    expect(g.beneficiaryNif).toBe("505305500");
  });

  test("extrai programme e fund da config", () => {
    const g = mapEuGrant(row0, PRR_CFG);
    expect(g.programme).toBe("PRR");
    expect(g.fund).toBe("RRF");
  });

  test("extrai município (localizacao_sede)", () => {
    const g = mapEuGrant(row3, PRR_CFG);
    expect(g.municipality).toBe("Porto");
  });

  test("operationTitle fica com o código do projecto", () => {
    const g = mapEuGrant(row2, PRR_CFG);
    expect(g.operationTitle).toBe("14/C16-i02/2023.P7482");
  });
});

describe("mapEuGrant — montantes", () => {
  test("approvedAmount parse numérico (inteiro)", () => {
    const g = mapEuGrant(row2, PRR_CFG);
    expect(g.approvedAmount).toBe(12390);
  });

  test("paidAmount parse numérico (igual a aprovado)", () => {
    const g = mapEuGrant(row2, PRR_CFG);
    expect(g.paidAmount).toBe(12390);
  });

  test("paidAmount = 0 → 0, não null", () => {
    const g = mapEuGrant(row1, PRR_CFG);
    expect(g.paidAmount).toBe(0);
  });

  test("amount como string numérica é parseado", () => {
    const rec = { ...row0, valor_contratado: "99999,50" };
    const g = mapEuGrant(rec, PRR_CFG);
    expect(g.approvedAmount).toBe(99999.5);
  });
});

describe("mapEuGrant — normalização NIF", () => {
  test("NIF com 9 dígitos limpos → devolvido como string", () => {
    expect(mapEuGrant(row3, PRR_CFG).beneficiaryNif).toBe("508188423");
  });

  test("NIF com menos de 9 dígitos → null", () => {
    const rec = { ...row0, nif_entidade: "12345" };
    expect(mapEuGrant(rec, PRR_CFG).beneficiaryNif).toBeNull();
  });

  test("NIF como número inteiro → convertido para string 9 dígitos", () => {
    const rec = { ...row0, nif_entidade: 508188423 };
    expect(mapEuGrant(rec, PRR_CFG).beneficiaryNif).toBe("508188423");
  });

  test("NIF null → beneficiaryNif null", () => {
    const rec = { ...row0, nif_entidade: null };
    expect(mapEuGrant(rec, PRR_CFG).beneficiaryNif).toBeNull();
  });

  test("NIF com caracteres não numéricos → dígitos extraídos", () => {
    // ex: "PT508188423" → "508188423"
    const rec = { ...row0, nif_entidade: "PT508188423" };
    expect(mapEuGrant(rec, PRR_CFG).beneficiaryNif).toBe("508188423");
  });
});

describe("mapEuGrant — id estável", () => {
  test("id contém o código do projecto", () => {
    const g = mapEuGrant(row0, PRR_CFG);
    expect(g.id).toContain("15/C03-i01/2025.PPRR-RE-C03-i01-15-000240");
  });

  test("id é determinístico — mesma entrada, mesmo id", () => {
    const id1 = mapEuGrant(row0, PRR_CFG).id;
    const id2 = mapEuGrant(row0, PRR_CFG).id;
    expect(id1).toBe(id2);
  });

  test("mesmo NIF, projecto diferente → ids diferentes", () => {
    // row3 e row4 têm o mesmo NIF mas cd_projeto diferente
    const g3 = mapEuGrant(row3, PRR_CFG);
    const g4 = mapEuGrant(row4, PRR_CFG);
    expect(g3.id).not.toBe(g4.id);
  });
});

describe("mapEuGrant — raw preservado", () => {
  test("raw contém o registo original completo", () => {
    const g = mapEuGrant(row2, PRR_CFG);
    expect(g.raw).toMatchObject({ nif_entidade: "501373357", cd_projeto: "14/C16-i02/2023.P7482" });
  });
});
