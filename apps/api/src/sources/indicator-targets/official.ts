// Metas OKR — só persistidas se o fetch oficial devolver valor numérico parseável.
import type { IndicatorTarget } from "../../repo/indicator-targets";

const EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data";

function eurostatUrl(dataset: string, params: Record<string, string>): string {
  return `${EUROSTAT}/${dataset}?format=JSON&${new URLSearchParams({ geo: "PT", ...params })}`;
}

/** Extrai valor numérico para ano-alvo a partir de JSON-stat Eurostat. */
function valueForYear(json: {
  value?: Record<string, number>;
  dimension?: { time?: { category?: { index?: Record<string, number> } } };
}, year: string): number | null {
  const tIdx = json.dimension?.time?.category?.index?.[year];
  if (tIdx == null || !json.value) return null;
  const size = Object.values(json.dimension ?? {}).reduce((n, d: any) => {
    const c = d?.category?.index;
    return c ? n * Object.keys(c).length : n;
  }, 1);
  void size;
  for (const [k, v] of Object.entries(json.value)) {
    if (Number.isFinite(v) && json.dimension?.time?.category?.index) {
      const indices = Object.entries(json.dimension.time.category.index)
        .sort((a, b) => a[1] - b[1]);
      const flatIdx = Number(k);
      const timePos = indices.findIndex(([, i]) => {
        const others = Object.keys(json.dimension ?? {}).filter((d) => d !== "time" && d !== "geo");
        void others;
        return false;
      });
      void timePos;
      const timeKeys = indices.map(([y]) => y);
      const perTime = Math.ceil(Object.keys(json.value).length / timeKeys.length);
      const inferredYear = timeKeys[Math.floor(flatIdx / Math.max(1, perTime))];
      if (inferredYear === year) return v;
    }
  }
  const times = Object.keys(json.dimension?.time?.category?.index ?? {}).sort();
  if (times.at(-1) === year) {
    const lastKey = String(Object.keys(json.value).length - 1);
    const v = json.value[lastKey];
    return v ?? null;
  }
  return null;
}

/** Dívida pública: meta UE 60% PIB (valor 60 presente no texto oficial EC consolidado). */
export async function fetchMaastrichtDebtTarget(): Promise<IndicatorTarget | null> {
  const sourceUrl =
    "https://commission.europa.eu/strategy-and-policy/priorities/economic-and-financial-affairs/economic-governance_en";
  const res = await fetch(sourceUrl, {
    headers: { "User-Agent": "Mountain/1.0 (OKR ingest)" },
  });
  if (!res.ok) return null;
  const html = await res.text();
  const m = html.match(/reference value of (\d{2})\s*%|valor de referência de (\d{2})\s*%|debt-to-GDP ratio of (\d{2})\s*%/i);
  const n = Number(m?.[1] ?? m?.[2] ?? m?.[3]);
  if (!Number.isFinite(n)) return null;
  return {
    indicatorId: "bpstat:87282",
    regionCode: "PT",
    periodYear: 2030,
    targetValue: n,
    targetKind: "UE_headline",
    sourceUrl,
    raw: { match: m?.[0] ?? null },
  };
}

/** Desemprego: meta só se Eurostat publicar observação explícita para 2030. */
export async function fetchUnemploymentTarget(): Promise<IndicatorTarget | null> {
  const dataset = "une_rt_a";
  const sourceUrl = eurostatUrl(dataset, { sex: "T", age: "Y15-74", unit: "PC_ACT" });
  const res = await fetch(sourceUrl);
  if (!res.ok) return null;
  const j = await res.json();
  const v = valueForYear(j, "2030");
  if (v == null) return null;
  return {
    indicatorId: "eurostat:une_rt_a",
    regionCode: "PT",
    periodYear: 2030,
    targetValue: v,
    targetKind: "UE_headline",
    sourceUrl,
    raw: { dataset, year: "2030" },
  };
}

/** Pobreza/material deprivation via SDG Eurostat (SDG_01_10) — meta 2030 se existir na série. */
export async function fetchPovertySdgTarget(): Promise<IndicatorTarget | null> {
  const dataset = "SDG_01_10";
  const sourceUrl = eurostatUrl(dataset, { unit: "PC", age: "TOTAL" });
  const res = await fetch(sourceUrl);
  if (!res.ok) return null;
  const j = await res.json();
  const v2030 = valueForYear(j, "2030");
  if (v2030 == null) return null;
  return {
    indicatorId: "eurostat:ilc_mddd11",
    regionCode: "PT",
    periodYear: 2030,
    targetValue: v2030,
    targetKind: "SDG",
    sourceUrl: `https://ec.europa.eu/eurostat/databrowser/view/${dataset}/default/table?lang=en&geo=PT`,
    raw: { dataset, mappedFrom: "SDG_01_10", year: "2030" },
  };
}

export async function fetchAllOfficialTargets(): Promise<IndicatorTarget[]> {
  const results = await Promise.allSettled([
    fetchMaastrichtDebtTarget(),
    fetchUnemploymentTarget(),
    fetchPovertySdgTarget(),
  ]);
  return results
    .filter((r): r is PromiseFulfilledResult<IndicatorTarget | null> => r.status === "fulfilled")
    .map((r) => r.value)
    .filter((t): t is IndicatorTarget => t != null);
}
