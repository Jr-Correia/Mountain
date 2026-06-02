import { sql } from "../db/client";
import { getSignals } from "./signals";

export interface MunicipalityImpact {
  name: string;
  population: number;
  unemployment: number;
  purchasingPower: number;
  region: string | null;
  totalSpending: number;
  perCapita: number;
  contractCount: number;
  ajusteShare: number; // 0-1
  signalCount: number;
  tensionIndex: number; // 0-100, agregado e EXPERIMENTAL
  breakdown: { socioeconomic: number; opacity: number; signals: number }; // contribuições (pontos)
}

/**
 * Impacto da contratação na sociedade, por município. Cruza gasto público com
 * indicadores socioeconómicos (seed) e densidade de sinais. O índice de tensão
 * é AGREGADO e EXPERIMENTAL — uma pista, não um veredicto.
 */
export async function impactByMunicipality(): Promise<MunicipalityImpact[]> {
  const munis = await sql`SELECT * FROM municipalities`;
  const signals = await getSignals();
  const out: MunicipalityImpact[] = [];

  for (const m of munis as any[]) {
    const [agg] = await sql`
      SELECT coalesce(sum(value_eur), 0)::float AS total,
        count(*)::int AS n,
        coalesce(sum(value_eur) FILTER (WHERE procedure_type ILIKE '%ajuste%'), 0)::float AS ajuste
      FROM contracts
      WHERE contracting_authority ILIKE ${"%" + m.name + "%"} AND value_eur IS NOT NULL`;

    const total = agg.total as number;
    const perCapita = m.population ? total / m.population : 0;
    const ajusteShare = total ? (agg.ajuste as number) / total : 0;
    const signalCount = signals.filter(
      (s) => s.authority && s.authority.toLowerCase().includes(String(m.name).toLowerCase())
    ).length;
    const unemp = Number(m.unemployment_rate ?? 0);
    const pp = Number(m.purchasing_power ?? 100);

    // Índice de tensão (0-100): vulnerabilidade socioeconómica (desemprego + baixo poder
    // de compra) + opacidade da contratação (ajuste direto) + densidade de sinais.
    const vulnerability = Math.min(1, (Math.min(unemp, 15) / 15) * 0.6 + (Math.max(0, 100 - pp) / 40) * 0.4);
    const socioeconomic = Math.round(vulnerability * 40);
    const opacity = Math.round(ajusteShare * 30);
    const signalsPts = Math.round(Math.min(1, signalCount / 3) * 30);
    const tensionIndex = Math.min(100, socioeconomic + opacity + signalsPts);

    out.push({
      name: m.name, population: m.population, unemployment: unemp,
      purchasingPower: pp, region: m.region ?? null,
      totalSpending: total, perCapita, contractCount: agg.n, ajusteShare,
      signalCount, tensionIndex,
      breakdown: { socioeconomic, opacity, signals: signalsPts },
    });
  }
  return out.sort((a, b) => b.tensionIndex - a.tensionIndex);
}

export interface ForecastPoint { month: string; value: number; kind: "history" | "forecast"; }

/** Previsão simples (regressão linear) do gasto público mensal. EXPERIMENTAL. */
export async function spendingForecast(months = 6): Promise<ForecastPoint[]> {
  const rows = await sql`
    SELECT to_char(date_trunc('month', publication_date), 'YYYY-MM') AS month, sum(value_eur)::float AS total
    FROM contracts
    WHERE publication_date IS NOT NULL AND value_eur IS NOT NULL
    GROUP BY 1 ORDER BY 1`;
  const hist = (rows as any[]).map((r) => ({ month: r.month as string, value: r.total as number }));
  const out: ForecastPoint[] = hist.map((h) => ({ ...h, kind: "history" as const }));
  const n = hist.length;
  if (n < 2) return out;

  const xs = hist.map((_, i) => i);
  const ys = hist.map((h) => h.value);
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const slope = den ? num / den : 0;
  const intercept = my - slope * mx;

  let [yy, mm] = hist[n - 1].month.split("-").map(Number);
  for (let k = 1; k <= months; k++) {
    mm++; if (mm > 12) { mm = 1; yy++; }
    out.push({ month: `${yy}-${String(mm).padStart(2, "0")}`, value: Math.max(0, intercept + slope * (n - 1 + k)), kind: "forecast" });
  }
  return out;
}

export interface ZoneRisk {
  level: "district" | "municipality";
  district: string;
  municipality: string | null;
  contractCount: number;
  totalValue: number;
  ajusteCount: number;
  ajusteShare: number; // 0-1, ponderado por valor
  nearThresholdCount: number; // ajustes diretos com valor junto ao limite legal
  riskScore: number; // 0-100, EXPERIMENTAL — opacidade + densidade junto ao limite
}

/**
 * Risco de contratação agregado por geografia (distrito ou concelho), a partir
 * de execution_location ("Portugal, Distrito, Concelho"). Pensado para alimentar
 * um mapa de calor. O riskScore é uma PISTA agregada, não um veredicto.
 */
export async function riskByGeography(level: "district" | "municipality" = "district"): Promise<ZoneRisk[]> {
  // Alguns contratos têm várias localizações separadas por newline; usamos só a
  // primeira ("Portugal, Distrito, Concelho") para o mapa.
  const rows = await sql`
    WITH first_loc AS (
      -- multi-localização vem separada por newline OU por tags <BR/>; normaliza
      -- todas as tags para newline e fica só com a primeira localização.
      SELECT split_part(regexp_replace(execution_location, '<[^>]*>', chr(10), 'g'), chr(10), 1) AS part,
        value_eur, procedure_type
      FROM contracts
      WHERE execution_location IS NOT NULL AND value_eur IS NOT NULL
    ), loc AS (
      SELECT
        regexp_replace(btrim(split_part(part, ',', 2)), '\\s+', ' ', 'g') AS district,
        regexp_replace(btrim(split_part(part, ',', 3)), '\\s+', ' ', 'g') AS municipality,
        value_eur, procedure_type
      FROM first_loc
    )
    SELECT
      district,
      ${level === "municipality" ? sql`municipality` : sql`NULL`} AS municipality,
      count(*)::int AS n,
      coalesce(sum(value_eur), 0)::float AS total,
      count(*) FILTER (WHERE procedure_type ILIKE '%ajuste%')::int AS ajuste_n,
      coalesce(sum(value_eur) FILTER (WHERE procedure_type ILIKE '%ajuste%'), 0)::float AS ajuste_total,
      count(*) FILTER (WHERE procedure_type ILIKE '%ajuste%' AND (
        (value_eur >= 19000 AND value_eur < 20000) OR
        (value_eur >= 28500 AND value_eur < 30000) OR
        (value_eur >= 71250 AND value_eur < 75000)))::int AS near_n
    FROM loc
    WHERE district <> '' AND district <> 'Portugal'
    GROUP BY 1 ${level === "municipality" ? sql`, 2` : sql``}`;

  return (rows as any[])
    .filter((r) => r.n >= 5)
    .map((r) => {
      const ajusteShare = r.total > 0 ? r.ajuste_total / r.total : 0;
      const nearShare = r.ajuste_n > 0 ? r.near_n / r.ajuste_n : 0;
      const riskScore = Math.round(Math.min(100, ajusteShare * 60 + Math.min(1, nearShare) * 40));
      return {
        level,
        district: r.district,
        municipality: r.municipality ?? null,
        contractCount: r.n,
        totalValue: r.total,
        ajusteCount: r.ajuste_n,
        ajusteShare,
        nearThresholdCount: r.near_n,
        riskScore,
      };
    })
    .sort((a, b) => b.riskScore - a.riskScore);
}
