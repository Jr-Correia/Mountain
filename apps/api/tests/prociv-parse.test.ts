/**
 * Testa o parser puro do conector PROCIV / ANEPC contra um fixture REAL
 * capturado da API pública de ocorrências de Proteção Civil (api.fogos.pt —
 * espelho do SADO/ANEPC) em 2026-06-05.
 *
 * A API expõe a taxonomia completa de ocorrências da Autoridade Nacional de
 * Emergência e Proteção Civil (incêndios, acidentes, resgates, inundações,
 * riscos tecnológicos, operações). Sem rede, sem BD — só transformação.
 */

import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  mapProciv,
  classifyOccurrence,
  procivSeverity,
  procivOccurredAt,
  type ProcivFeed,
} from "../src/sources/prociv/parse";

const FIXTURE = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures/prociv-occurrences.json"), "utf-8"),
) as ProcivFeed;

describe("classifyOccurrence — taxonomia real ANEPC", () => {
  it("incêndio rural (isFire) → incêndio", () => {
    expect(classifyOccurrence({ isFire: true, natureza: "Mato" })).toBe("incêndio");
    expect(classifyOccurrence({ isFire: true, natureza: "Agrícola" })).toBe("incêndio");
    expect(classifyOccurrence({ isFire: true, natureza: "Povoamento Florestal" })).toBe("incêndio");
  });

  it("Riscos Tecnológicos habitacional/industrial → incêndio-urbano", () => {
    expect(
      classifyOccurrence({ familiaName: "Riscos Tecnológicos", natureza: "Habitacional" }),
    ).toBe("incêndio-urbano");
  });

  it("Riscos Tecnológicos fuga de gás/químicos → risco-tecnológico", () => {
    expect(
      classifyOccurrence({ familiaName: "Riscos Tecnológicos", natureza: "Fuga de Gás em conduta" }),
    ).toBe("risco-tecnológico");
    expect(
      classifyOccurrence({ familiaName: "Riscos Tecnológicos", natureza: "Químicos, dentro de uma instalação" }),
    ).toBe("risco-tecnológico");
  });

  it("colisão/despiste/atropelamento → acidente", () => {
    expect(
      classifyOccurrence({ familiaName: "Protecção e Assistência a Pessoas e Bens", natureza: "Colisão rodoviária" }),
    ).toBe("acidente");
    expect(classifyOccurrence({ natureza: "Despiste" })).toBe("acidente");
    expect(classifyOccurrence({ natureza: "Atropelamento rodoviário" })).toBe("acidente");
  });

  it("busca e resgate → resgate", () => {
    expect(
      classifyOccurrence({ natureza: "Busca e Resgate Terrestre, de Pessoas" }),
    ).toBe("resgate");
    expect(classifyOccurrence({ natureza: "Busca e Resgate Terrestre, de Animais" })).toBe("resgate");
  });

  it("inundação → cheia", () => {
    expect(classifyOccurrence({ natureza: "Inundação de estruturas por água canalizada" })).toBe("cheia");
    expect(
      classifyOccurrence({ familiaName: "Riscos Mistos", natureza: "Abastecimento de Água à População" }),
    ).toBe("cheia");
  });

  it("operações e estados de alerta → operação", () => {
    expect(
      classifyOccurrence({ familiaName: "Operações  e Estados de Alerta", natureza: "Operações Nacionais de Assistência" }),
    ).toBe("operação");
  });

  it("fallback desconhecido → proteção-civil", () => {
    expect(classifyOccurrence({ natureza: "Algo Estranho" })).toBe("proteção-civil");
    expect(classifyOccurrence({})).toBe("proteção-civil");
  });
});

describe("procivSeverity — mapeia o estado/cor SADO", () => {
  it("important=true → vermelho", () => {
    expect(procivSeverity({ important: true })).toBe("vermelho");
  });
  it("statusColor vermelho (B81E1F/FF...) → laranja se em curso", () => {
    expect(procivSeverity({ statusColor: "B81E1F", status: "Em Curso" })).toBe("laranja");
  });
  it("conclusão/vigilância → null", () => {
    expect(procivSeverity({ status: "Conclusão" })).toBeNull();
    expect(procivSeverity({})).toBeNull();
  });
});

describe("procivOccurredAt — timestamp", () => {
  it("usa dateTime.sec (epoch) quando presente", () => {
    // 1642461180 = 2022-01-17T23:13:00Z (aprox)
    expect(procivOccurredAt({ dateTime: { sec: 1642461180 } })).toBe(
      new Date(1642461180 * 1000).toISOString(),
    );
  });
  it("cai para date+hour (DD-MM-YYYY + HH:MM) quando sem epoch", () => {
    expect(procivOccurredAt({ date: "17-01-2022", hour: "23:13" })).toBe("2022-01-17T23:13");
  });
  it("date sem hour", () => {
    expect(procivOccurredAt({ date: "18-01-2022" })).toBe("2022-01-18");
  });
  it("sem nada → null", () => {
    expect(procivOccurredAt({})).toBeNull();
  });
});

describe("mapProciv — fixture real (8 ocorrências, 5 famílias)", () => {
  const out = mapProciv(FIXTURE);

  it("mapeia todas as ocorrências com coordenadas", () => {
    expect(out.length).toBe(8);
  });

  it("ids têm prefixo prociv- e são únicos", () => {
    for (const e of out) expect(e.id).toMatch(/^prociv-/);
    expect(new Set(out.map((e) => e.id)).size).toBe(8);
  });

  it("source é prociv (ANEPC)", () => {
    for (const e of out) expect(e.source).toBe("prociv.anepc");
  });

  it("cobre os tipos de ocorrência presentes no fixture", () => {
    const types = new Set(out.map((e) => e.type));
    expect(types.has("incêndio")).toBe(true);          // fogos ativos
    expect(types.has("incêndio-urbano")).toBe(true);   // Habitacional (Riscos Tecnológicos)
    expect(types.has("operação")).toBe(true);          // Operações e Estados de Alerta
    expect(types.has("proteção-civil")).toBe(true);    // Limpeza de Via (Pessoas e Bens)
  });

  it("lat/lng numéricos e region preenchidos", () => {
    for (const e of out) {
      expect(typeof e.lat).toBe("number");
      expect(typeof e.lng).toBe("number");
      expect(e.region).toBeTruthy();
    }
  });

  it("título inclui natureza e localização", () => {
    const fire = out.find((e) => e.type === "incêndio");
    expect(fire!.title.length).toBeGreaterThan(0);
    expect(fire!.title).toContain("—");
  });

  it("occurredAt em ISO para todas", () => {
    for (const e of out) {
      expect(e.occurredAt).toBeTruthy();
      expect(String(e.occurredAt)).toMatch(/^\d{4}-\d{2}-\d{2}/);
    }
  });

  it("raw preserva o registo integral (sadoId, dico)", () => {
    const first = out[0];
    expect(first.raw).toHaveProperty("sadoId");
  });

  it("descarta registos sem coordenadas", () => {
    const r = mapProciv({
      data: [
        { id: "x", lat: null, lng: null, natureza: "Mato" },
        { id: "y", lat: 40, lng: -8, natureza: "Mato", isFire: true },
      ],
    });
    expect(r.length).toBe(1);
    expect(r[0].id).toBe("prociv-y");
  });

  it("tolera feed vazio/sem data", () => {
    expect(mapProciv({})).toEqual([]);
    expect(mapProciv({ data: [] })).toEqual([]);
    expect(mapProciv(null as any)).toEqual([]);
  });
});
