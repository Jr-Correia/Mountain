// Interligação município-nível: cruza a TESE da plataforma — concelhos onde a
// criminalidade é alta E a contratação da câmara é suspeita (muito ajuste direto
// ou sinais ativos). Junta INE (taxa de criminalidade por concelho) com os
// contratos das câmaras municipais e os sinais, pela chave concelho normalizado.

import { sql } from "../db/client";
import { cached, ANALYSIS_TTL } from "../cache";
import { getSignals } from "./signals";

const CRIME = "ine:0008074"; // Taxa de criminalidade (‰), categoria "Total", por concelho

/** Normaliza nome de concelho: minúsculas, sem acentos, espaços colapsados. */
export function normConcelho(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Extrai o concelho de uma autoridade adjudicante "{NIF} - Município de {X}". */
export function concelhoFromAuthority(authority: string): string | null {
  const afterNif = authority.includes(" - ")
    ? authority.split(" - ").slice(1).join(" - ")
    : authority;
  const m = /Munic[íi]pio d[eao]s?\s+(.+)$/i.exec(afterNif.trim());
  return m ? m[1].trim() : null;
}

export interface MunicipioCross {
  concelho: string;
  crimeRate: number | null; // ‰, categoria Total, último ano
  crimeYear: number | null;
  contractCount: number;
  contractTotal: number; // € adjudicado pela câmara
  ajustePct: number; // % do valor em ajuste direto
  signalCount: number; // sinais associados à câmara
  flag: boolean; // crime no top-tercil E (ajuste alto OU sinais) — "a investigar"
}

export async function getMunicipalCross(): Promise<MunicipioCross[]> {
  // 1) Taxa de criminalidade "Total" por concelho, último ano disponível.
  const crimeRows = (await sql`
    WITH t AS (
      SELECT region, value::float AS rate, period_year,
        row_number() OVER (PARTITION BY region ORDER BY period_year DESC) AS rn
      FROM indicator_values
      WHERE indicator_id = ${CRIME} AND category = 'Total' AND value IS NOT NULL
    )
    SELECT region, rate, period_year AS year FROM t WHERE rn = 1`) as any[];
  const crime = new Map<string, { rate: number; year: number; name: string }>();
  for (const r of crimeRows) crime.set(normConcelho(r.region), { rate: r.rate, year: r.year, name: r.region });

  // 2) Contratos de câmaras municipais, agregados por autoridade (filtro largo no SQL,
  //    extração precisa em JS — descarta "Serviços Municipalizados", "Intermunicipal", etc.).
  const contractRows = (await sql`
    SELECT contracting_authority AS authority,
      count(*)::int AS n,
      coalesce(sum(value_eur), 0)::float AS total,
      coalesce(sum(value_eur) FILTER (WHERE procedure_type ILIKE '%ajuste%'), 0)::float AS ajuste_total
    FROM contracts
    WHERE contracting_authority ILIKE '%Munic%'
    GROUP BY 1`) as any[];

  // 3) Sinais por autoridade (da cache — não recalcula).
  const signals = await cached("signals", ANALYSIS_TTL, getSignals);
  const sigByAuth = new Map<string, number>();
  for (const s of signals) if (s.authority) sigByAuth.set(s.authority, (sigByAuth.get(s.authority) ?? 0) + 1);

  // Agrega contratos + sinais por concelho normalizado.
  const agg = new Map<string, { concelho: string; n: number; total: number; ajuste: number; sig: number }>();
  for (const r of contractRows) {
    const conc = concelhoFromAuthority(r.authority);
    if (!conc) continue;
    const key = normConcelho(conc);
    const cur = agg.get(key) ?? { concelho: crime.get(key)?.name ?? conc, n: 0, total: 0, ajuste: 0, sig: 0 };
    cur.n += r.n;
    cur.total += r.total;
    cur.ajuste += r.ajuste_total;
    cur.sig += sigByAuth.get(r.authority) ?? 0;
    agg.set(key, cur);
  }

  // 4) Junta com criminalidade.
  const out: MunicipioCross[] = [];
  for (const [key, a] of agg) {
    const c = crime.get(key);
    const ajustePct = a.total > 0 ? Math.round((a.ajuste / a.total) * 100) : 0;
    out.push({
      concelho: a.concelho,
      crimeRate: c?.rate ?? null,
      crimeYear: c?.year ?? null,
      contractCount: a.n,
      contractTotal: a.total,
      ajustePct,
      signalCount: a.sig,
      flag: false,
    });
  }

  // 5) Flag "a investigar": criminalidade no top-tercil E (ajuste ≥60% OU sinais ativos).
  //    Indício de cruzamento, NUNCA veredicto — linguagem cautelosa no frontend.
  const rates = out.filter((o) => o.crimeRate != null).map((o) => o.crimeRate!).sort((a, b) => a - b);
  const p66 = rates.length ? rates[Math.floor(rates.length * 0.66)] : Infinity;
  for (const o of out) {
    o.flag = o.crimeRate != null && o.crimeRate >= p66 && (o.ajustePct >= 60 || o.signalCount > 0);
  }

  // Flagged primeiro, depois por valor adjudicado.
  out.sort((a, b) => Number(b.flag) - Number(a.flag) || b.contractTotal - a.contractTotal);
  return out;
}
