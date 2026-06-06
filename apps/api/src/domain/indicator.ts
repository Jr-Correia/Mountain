// Modelo genérico de indicador estatístico + observação (série temporal).
// Toda a fonte (INE, Eurostat, BPstat, …) mapeia para estes dois tipos.

export interface Indicator {
  id: string;            // "ine:0008074" | "eurostat:demo_pjan" | "bpstat:12559089"
  source: string;        // "INE" | "Eurostat" | "BPstat"
  code: string;          // código nativo da fonte
  name: string;
  theme: string | null;  // "justiça" | "população" | "economia" | …
  unit: string | null;
  geoLevel: string | null;   // "país" | "nuts2" | "nuts3" | "município"
  periodicity: string | null; // "anual" | "trimestral" | "mensal"
  sourceUrl: string | null;
  lastPeriod: string | null;
  meta?: unknown;
}

export interface IndicatorValue {
  indicatorId: string;
  regionCode: string;       // geocod nativo; "" se país/sem geo
  region: string | null;    // nome legível
  period: string;           // "2022" | "2022-Q1" | "2022-03"
  periodYear: number | null;
  category: string;         // dimensão extra; "" se n/a
  value: number | null;
  // Todas as dimensões brutas do ponto (dim_1, dim_1_t, dim_2, dim_2_t, …) — preservação máxima.
  dims?: Record<string, string> | null;
}
