/** Pesos determinísticos da fila Maven — ver spec §4.2. */

export const SEVERITY_WEIGHT = { alto: 30, medio: 15, baixo: 0 } as const;

export const CONFIDENCE_WEIGHT = { exato: 20, derivado: 10, provavel: 5 } as const;

export const VERDICT_ADJUST = { provavel: 10, coincidencia: -15, incerto: 0 } as const;

export const KIND_WEIGHT: Record<string, number> = {
  sancao: 25,
  fracionamento: 20,
  concentracao: 18,
  ted: 15,
  eleito: 15,
  media: 12,
  discovery: 12,
  _default: 8,
};

export const SCORE_CAP = 100;
