import { sql } from "../db/client";
import { getSignals } from "./signals";
import { ensureMatViewsFresh } from "../matviews";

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
  const signals = await getSignals();
  const out: MunicipalityImpact[] = [];

  // Uma só query (era N+1: um full scan por município). O `contracting_authority
  // ILIKE '%nome%'` é agora indexável via trigram (idx_contracts_authority_trgm,
  // migração 021), por isso o LATERAL faz um index scan por município em vez de
  // varrer os ~2M contratos N vezes.
  const munis = (await sql`
    SELECT m.name, m.population, m.unemployment_rate, m.purchasing_power, m.region,
      coalesce(agg.total, 0)::float AS total,
      coalesce(agg.n, 0)::int        AS n,
      coalesce(agg.ajuste, 0)::float AS ajuste
    FROM municipalities m
    LEFT JOIN LATERAL (
      SELECT sum(value_eur)::float AS total, count(*)::int AS n,
        sum(value_eur) FILTER (WHERE procedure_type ILIKE '%ajuste%')::float AS ajuste
      FROM contracts
      WHERE contracting_authority ILIKE '%' || m.name || '%' AND value_eur IS NOT NULL
    ) agg ON true`) as any[];

  for (const m of munis) {
    const total = m.total as number;
    const perCapita = m.population ? total / m.population : 0;
    const ajusteShare = total ? (m.ajuste as number) / total : 0;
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
      totalSpending: total, perCapita, contractCount: m.n, ajusteShare,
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
  await ensureMatViewsFresh();
  // Lê a MV mv_geo_risk (execution_location já parseado em distrito/concelho na
  // ingestão — migração 021) e reagrega. Antes esta query varria ~2M contratos e
  // fazia regexp_replace+split_part por linha, em CADA warm e para cada nível.
  const rows = level === "municipality"
    ? await sql`
        SELECT district, municipality, n, total, ajuste_n, ajuste_total, near_n
        FROM mv_geo_risk`
    : await sql`
        SELECT district, NULL::text AS municipality,
          sum(n)::int AS n, sum(total)::float AS total,
          sum(ajuste_n)::int AS ajuste_n, sum(ajuste_total)::float AS ajuste_total,
          sum(near_n)::int AS near_n
        FROM mv_geo_risk GROUP BY district`;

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
