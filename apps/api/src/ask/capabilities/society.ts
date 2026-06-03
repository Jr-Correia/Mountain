import { z } from "zod";
import type { Capability } from "../capability";
import { riskByGeography, impactByMunicipality } from "../../analysis/society";

export const riscoGeografia: Capability<{ nivel?: "district" | "municipality" }> = {
  id: "risco_geografia",
  description: "Risco de contratação por geografia (distrito ou concelho): opacidade + densidade junto ao limite legal.",
  examples: ["distritos com mais risco", "risco por concelho"],
  params: z.object({ nivel: z.enum(["district", "municipality"]).optional() }),
  async run({ nivel }) {
    const rows = await riskByGeography(nivel ?? "district");
    const top = rows.slice(0, 20);
    return {
      summary: { nivel: nivel ?? "district", top: top.slice(0, 8).map((r) => ({ zona: r.municipality ?? r.district, risco: r.riskScore })) },
      sources: [],
      viz: { kind: "bar", data: top.map((r) => ({ zona: r.municipality ?? r.district, risco: r.riskScore })) },
      notes: ["riskScore é uma PISTA agregada, não um veredicto."],
    };
  },
};

export const impactoMunicipio: Capability<Record<string, never>> = {
  id: "impacto_municipio",
  description: "Índice de tensão por município: gasto público cruzado com vulnerabilidade socioeconómica e densidade de sinais.",
  examples: ["concelhos sob mais tensão", "impacto da contratação por município"],
  params: z.object({}),
  async run() {
    const rows = await impactByMunicipality();
    const top = rows.slice(0, 20);
    return {
      summary: { top: top.slice(0, 8).map((r) => ({ municipio: r.name, tensao: r.tensionIndex })) },
      sources: [],
      viz: { kind: "bar", data: top.map((r) => ({ municipio: r.name, tensao: r.tensionIndex })) },
      notes: ["Índice de tensão é AGREGADO e EXPERIMENTAL."],
    };
  },
};
