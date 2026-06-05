/**
 * Tabela autoritativa estática: código DICOFRE de distrito (2 dígitos) → nome.
 *
 * Os 2 primeiros dígitos do geocod (DICOFRE de 4 dígitos do município) são o
 * código de distrito. Esta correspondência é fixa e estável:
 *   01–18  distritos de Portugal continental
 *   31,32  Região Autónoma da Madeira (Madeira, Porto Santo)
 *   41–49  ilhas da Região Autónoma dos Açores
 *
 * O nuts2 indicado é a NUTS II "histórica/estável" mais comum do distrito; serve
 * de fallback enquanto o enriquecimento por município (NUTS 2024, não-1:1 com o
 * distrito) não está disponível. É preenchido só quando inequívoco — caso
 * contrário fica null e é deixado ao enriquecimento por município.
 */

export interface DistritoInfo {
  /** Nome do distrito (ou da RA, para os códigos insulares) */
  nome: string;
  /** NUTS II estável quando inequívoco para todo o distrito; null se ambígua */
  nuts2: string | null;
}

/** Mapa código-distrito (2 dígitos DICOFRE) → { nome, nuts2 }. */
export const DISTRITOS: Record<string, DistritoInfo> = {
  // ── Continente ───────────────────────────────────────────────────────────
  "01": { nome: "Aveiro", nuts2: null },                 // Norte + Centro
  "02": { nome: "Beja", nuts2: "Alentejo" },
  "03": { nome: "Braga", nuts2: "Norte" },
  "04": { nome: "Bragança", nuts2: "Norte" },
  "05": { nome: "Castelo Branco", nuts2: "Centro" },
  "06": { nome: "Coimbra", nuts2: "Centro" },
  "07": { nome: "Évora", nuts2: "Alentejo" },
  "08": { nome: "Faro", nuts2: "Algarve" },
  "09": { nome: "Guarda", nuts2: "Centro" },
  "10": { nome: "Leiria", nuts2: null },                 // Centro + Oeste e Vale do Tejo
  "11": { nome: "Lisboa", nuts2: null },                 // Grande Lisboa + Oeste e Vale do Tejo
  "12": { nome: "Portalegre", nuts2: "Alentejo" },
  "13": { nome: "Porto", nuts2: "Norte" },
  "14": { nome: "Santarém", nuts2: null },               // Oeste e Vale do Tejo + Alentejo
  "15": { nome: "Setúbal", nuts2: null },                // Península de Setúbal + Alentejo
  "16": { nome: "Viana do Castelo", nuts2: "Norte" },
  "17": { nome: "Vila Real", nuts2: "Norte" },
  "18": { nome: "Viseu", nuts2: null },                  // Norte + Centro
  // ── Madeira ──────────────────────────────────────────────────────────────
  "31": { nome: "Madeira", nuts2: "Região Autónoma da Madeira" },
  "32": { nome: "Madeira", nuts2: "Região Autónoma da Madeira" }, // Porto Santo
  // ── Açores (ilhas) ─────────────────────────────────────────────────────────
  "41": { nome: "Açores", nuts2: "Região Autónoma dos Açores" },  // Santa Maria
  "42": { nome: "Açores", nuts2: "Região Autónoma dos Açores" },  // São Miguel
  "43": { nome: "Açores", nuts2: "Região Autónoma dos Açores" },  // Terceira
  "44": { nome: "Açores", nuts2: "Região Autónoma dos Açores" },  // Graciosa
  "45": { nome: "Açores", nuts2: "Região Autónoma dos Açores" },  // São Jorge
  "46": { nome: "Açores", nuts2: "Região Autónoma dos Açores" },  // Pico
  "47": { nome: "Açores", nuts2: "Região Autónoma dos Açores" },  // Faial
  "48": { nome: "Açores", nuts2: "Região Autónoma dos Açores" },  // Flores
  "49": { nome: "Açores", nuts2: "Região Autónoma dos Açores" },  // Corvo
};

/** Devolve a info de distrito a partir do geocod (usa os 2 primeiros dígitos). */
export function distritoForGeocod(geocod: string): DistritoInfo | null {
  const prefix = String(geocod).trim().slice(0, 2);
  return DISTRITOS[prefix] ?? null;
}
