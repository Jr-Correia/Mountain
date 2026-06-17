import { sql } from "./db/client";
import { cacheSet, zsetReplace, ANALYSIS_TTL } from "./cache";
import { getSignals } from "./analysis/signals";
import { getGraph } from "./analysis/graph";
import { detectCoalitions } from "./analysis/coalitions";
import { impactByMunicipality, spendingForecast, riskByGeography } from "./analysis/society";
import { loadEdges } from "./analysis/network";
import { getOverview, getSourcesHealth } from "./analysis/overview";
import { getExploreGraph } from "./analysis/graph-explore";
import { workbenchThemes, listWorkbenchFields } from "./analysis/workbench";

const label = (s: string) => s.match(/^\d{9}\s*-\s*(.+)$/)?.[1] ?? s;

/** Rankings instantâneos em Redis (ZSET): top fornecedores/adjudicantes/suspeitos. */
async function warmRankings(signals: { authority: string | null; contractor: string | null; score: number }[]) {
  const [topContractors, topAuthorities] = await Promise.all([
    sql`SELECT name, as_contractor_value AS v FROM entities WHERE as_contractor_value > 0 ORDER BY as_contractor_value DESC LIMIT 500`,
    sql`SELECT name, as_authority_value AS v FROM entities WHERE as_authority_value > 0 ORDER BY as_authority_value DESC LIMIT 500`,
  ]);
  // Entidades mais sinalizadas: soma dos scores dos sinais em que aparecem.
  const suspect = new Map<string, number>();
  for (const s of signals) {
    for (const name of [s.authority, s.contractor]) {
      if (name) suspect.set(label(name), (suspect.get(label(name)) ?? 0) + s.score);
    }
  }
  await Promise.all([
    zsetReplace("contractors", (topContractors as any[]).map((r) => ({ member: label(r.name), score: Number(r.v) }))),
    zsetReplace("authorities", (topAuthorities as any[]).map((r) => ({ member: label(r.name), score: Number(r.v) }))),
    zsetReplace("suspect", [...suspect.entries()].sort((a, b) => b[1] - a[1]).slice(0, 500).map(([member, score]) => ({ member, score }))),
  ]);
}

/**
 * Pré-calcula e guarda em cache as análises caras (e os rankings). Chamado no fim
 * de uma ingestão para que o custo (dezenas de segundos sobre milhões de linhas)
 * seja pago no job de ingestão e NUNCA num pedido do utilizador.
 */
export async function warmCache(): Promise<void> {
  const [signals, graph, coalitions, society, forecast, riskDistrict, riskMunicipality] = await Promise.all([
    getSignals(),
    getGraph(),
    detectCoalitions(),
    impactByMunicipality(),
    spendingForecast(),
    riskByGeography("district"),
    riskByGeography("municipality"),
  ]);
  await Promise.all([
    cacheSet("signals", signals, ANALYSIS_TTL),
    cacheSet("graph", graph, ANALYSIS_TTL),
    cacheSet("coalitions", coalitions, ANALYSIS_TTL),
    cacheSet("society", society, ANALYSIS_TTL),
    cacheSet("forecast", forecast, ANALYSIS_TTL),
    cacheSet("society:risk-map:district", riskDistrict, ANALYSIS_TTL),
    cacheSet("society:risk-map:municipality", riskMunicipality, ANALYSIS_TTL),
    warmRankings(signals),
  ]);

  // Pré-aquece a rede e a página-capa (Estado da Nação). Estas leem o cache de
  // signals/edges acabado de popular — o custo é pago aqui, no job de ingestão,
  // e NUNCA num pedido do utilizador (que passa a servir do cache em ~1ms).
  await loadEdges();
  await Promise.all([getOverview(), getSourcesHealth()]);
  // Grafo denso da rede 3D — a query de setor (CPV) é pesada; pré-computada aqui.
  await cacheSet("graph:explore", await getExploreGraph(600), ANALYSIS_TTL);

  await warmWorkbench().catch((e) => console.error("warm workbench falhou:", e?.message ?? e));
}

/**
 * Pré-aquece o catálogo da bancada a nível país: temas + 1.ª página dos temas
 * maiores. As chaves replicam as das rotas /workbench (themes e fields).
 */
async function warmWorkbench(): Promise<void> {
  const themes = await workbenchThemes({ geo: "pais" });
  await cacheSet("workbench:themes:pais:", themes, ANALYSIS_TTL);
  for (const { theme } of themes.slice(0, 10)) {
    const fields = await listWorkbenchFields({ theme, geo: "pais", limit: 60, offset: 0 });
    await cacheSet(`workbench:fields:pais::${theme}::60:0`, fields, ANALYSIS_TTL);
  }
}
