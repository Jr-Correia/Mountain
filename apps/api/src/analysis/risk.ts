/**
 * P4 — Índice de risco por região & previsão sazonal de catástrofes.
 *
 * EXPERIMENTAL: os scores e previsões aqui calculados são uma PISTA
 * estatística baseada em dados históricos. NÃO constituem previsão
 * operacional fiável. Não usar para decisões de protecção civil.
 *
 * Construído sobre hazards.ts (read-only — não editar esse ficheiro).
 */

import { sql } from "../db/client";
import { seasonality } from "./hazards";

// ---------------------------------------------------------------------------
// Tipos públicos
// ---------------------------------------------------------------------------

export interface RiskRegionRow {
  region: string;
  score: number;       // índice 0-100 (EXPERIMENTAL)
  count: number;       // total histórico de ocorrências
  recentCount: number; // ocorrências nos últimos 3 anos
  lastYear: number | null; // ano da ocorrência mais recente
}

export interface ForecastPoint {
  month: string;                    // "YYYY-MM"
  value: number;                    // ocorrências previstas/observadas
  kind: "history" | "forecast";
}

// ---------------------------------------------------------------------------
// Funções PURAS — exportadas para testes unitários
// ---------------------------------------------------------------------------

export interface RiskScoreInput {
  count: number;
  recentCount: number;
  avgSeverity: number; // numérico; 0 se não disponível
}

/**
 * Calcula o índice de risco 0-100 para uma região a partir de três componentes:
 *
 *  - Frequência histórica (40 pts): normalizada pelo máximo do conjunto.
 *    Passa como `count / maxCount`.
 *  - Recência (40 pts): `recentCount / count`; penaliza regiões inactivas.
 *  - Severidade média (20 pts): normalizada por uma referência de 10.
 *
 * EXPERIMENTAL: os pesos são arbitrários e devem ser revistos com dados reais.
 */
export function computeRiskScore(
  { count, recentCount, avgSeverity }: RiskScoreInput,
  maxCount: number
): number {
  if (count <= 0 || maxCount <= 0) return 0;

  const freqNorm   = count / maxCount;                         // [0,1]
  const recencyRatio = count > 0 ? recentCount / count : 0;   // [0,1]
  const sevNorm    = Math.min(1, avgSeverity / 10);            // [0,1]; ref = 10

  const raw =
    freqNorm   * 40 +
    recencyRatio * 40 +
    sevNorm    * 20;

  return Math.round(Math.min(100, Math.max(0, raw)));
}

/**
 * Projecta `months` meses futuros usando médias sazonais + tendência linear.
 *
 * @param monthlyAverages  Array de 12 entradas (índice 0 = Janeiro),
 *                         cada uma com a média histórica de ocorrências.
 * @param trendSlope       Variação média mensal (resultado de regressão linear
 *                         sobre os totais anuais, dividido por 12).
 * @param months           Número de meses a projectar (1-24).
 * @param referenceYearMonth  "YYYY-MM" do último mês histórico.
 * @returns Array de ForecastPoint com kind="forecast".
 *
 * EXPERIMENTAL — combinação simples; não incorpora sazonalidade interanual.
 */
export function projectSeasonal(
  monthlyAverages: number[],         // comprimento 12
  trendSlope: number,
  months: number,
  referenceYearMonth: string         // "YYYY-MM"
): ForecastPoint[] {
  const out: ForecastPoint[] = [];
  let [yy, mm] = referenceYearMonth.split("-").map(Number);

  for (let k = 1; k <= months; k++) {
    mm++;
    if (mm > 12) { mm = 1; yy++; }

    const base = monthlyAverages[mm - 1] ?? 0; // média sazonal do mês
    const trend = trendSlope * k;               // tendência acumulada
    const value = Math.max(0, base + trend);

    out.push({
      month: `${yy}-${String(mm).padStart(2, "0")}`,
      value: Math.round(value * 10) / 10,
      kind: "forecast",
    });
  }

  return out;
}

// ---------------------------------------------------------------------------
// Funções com acesso a DB
// ---------------------------------------------------------------------------

/**
 * Índice de risco 0-100 por região para um dado tipo de evento.
 *
 * Combina:
 *   - Frequência histórica total (nº ocorrências).
 *   - Recência (ocorrências nos últimos 3 anos calendário completos).
 *   - Severidade média (coluna severity, mapeada para valor numérico).
 *
 * EXPERIMENTAL — ver computeRiskScore para detalhe dos pesos.
 */
export async function riskByRegion(type: string): Promise<RiskRegionRow[]> {
  const currentYear = new Date().getFullYear();
  const recentFrom  = `${currentYear - 3}-01-01`;

  const rows = await sql<Array<{
    region: string;
    count: number;
    recent_count: number;
    avg_severity: number | null;
    last_year: number | null;
  }>>`
    SELECT
      coalesce(region, 'Desconhecido') AS region,
      count(*)::int                                                   AS count,
      count(*) FILTER (WHERE occurred_at >= ${recentFrom}::date)::int AS recent_count,
      avg(
        CASE severity
          WHEN 'crítico'  THEN 10
          WHEN 'elevado'  THEN 7
          WHEN 'moderado' THEN 4
          WHEN 'baixo'    THEN 1
          ELSE 0
        END
      )::float                                                        AS avg_severity,
      max(extract(year FROM occurred_at))::int                        AS last_year
    FROM events
    WHERE type = ${type}
    GROUP BY coalesce(region, 'Desconhecido')
    ORDER BY count DESC
  `;

  if (rows.length === 0) return [];

  const maxCount = Math.max(...rows.map((r) => r.count));

  return rows
    .map((r) => ({
      region: r.region,
      score: computeRiskScore(
        {
          count:       r.count,
          recentCount: r.recent_count,
          avgSeverity: r.avg_severity ?? 0,
        },
        maxCount
      ),
      count:       r.count,
      recentCount: r.recent_count,
      lastYear:    r.last_year ?? null,
    }))
    .sort((a, b) => b.score - a.score);
}

/**
 * Previsão de ocorrências por mês combinando média sazonal histórica com tendência.
 *
 * Devolve primeiro o histórico mensal agregado (kind="history") e depois
 * os meses projectados (kind="forecast").
 *
 * @param type    Tipo de evento (ex: "incêndio").
 * @param months  Número de meses a prever (1-24, default 12).
 *
 * EXPERIMENTAL — previsão simples; não substitui modelos meteorológicos.
 */
export async function seasonalForecast(
  type: string,
  months = 12
): Promise<ForecastPoint[]> {
  // 1. Histórico mensal agregado (reutiliza seasonality de hazards.ts)
  const seasonal = await seasonality({ type });
  // seasonal: SeasonalityBucket[] com month 1-12

  // 2. Histórico por "YYYY-MM" para a linha temporal
  const histRows = await sql<Array<{ month: string; count: number }>>`
    SELECT
      to_char(date_trunc('month', occurred_at), 'YYYY-MM') AS month,
      count(*)::int                                          AS count
    FROM events
    WHERE type = ${type}
      AND occurred_at IS NOT NULL
    GROUP BY 1
    ORDER BY 1
  `;

  const history: ForecastPoint[] = histRows.map((r) => ({
    month: r.month,
    value: r.count,
    kind:  "history" as const,
  }));

  if (history.length === 0) return [];

  // 3. Tendência linear sobre a série histórica mensal
  const n  = history.length;
  const xs = history.map((_, i) => i);
  const ys = history.map((h) => h.value);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = den ? num / den : 0;

  // 4. Médias sazonais (índice 0-11) a partir dos buckets
  const monthlyAverages = seasonal.map((b) => b.count / Math.max(1, n / 12));

  // 5. Projectar
  const lastMonth = history[n - 1].month;
  const capped     = Math.min(24, Math.max(1, months));
  const projected  = projectSeasonal(monthlyAverages, slope, capped, lastMonth);

  return [...history, ...projected];
}
