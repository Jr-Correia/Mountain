// Lentes curadas do Observatório (Sub-projeto 2). Declarativas, versionadas — nunca auto-geradas.
// Cada lente agrupa indicadores país×ano relevantes para uma audiência.

export type Polarity = "higher_better" | "lower_better" | "neutral";

export interface LensIndicatorRef {
  seriesId: string;
  polarity: Polarity;
  /** Rótulo curto opcional (fallback: label da série). */
  shortLabel?: string;
}

export interface LensRelationRef {
  x: string;
  y: string;
  note: string;
}

export interface Lens {
  id: string;
  audience: string;
  title: string;
  rationale: string;
  indicators: LensIndicatorRef[];
  highlightedRelations: LensRelationRef[];
}

export const LENSES: Lens[] = [
  {
    id: "financeiro",
    audience: "financeiro",
    title: "Finanças públicas e contratos",
    rationale: "Despesa em contratos públicos e finanças das administrações — pistas de concentração e pressão orçamental, não veredictos.",
    indicators: [
      { seriesId: "contracts:total_value", polarity: "neutral", shortLabel: "Despesa em contratos" },
      { seriesId: "contracts:n_contracts", polarity: "neutral", shortLabel: "Nº contratos" },
      { seriesId: "ind:bpstat:12645509", polarity: "lower_better", shortLabel: "Saldo AP (défice/excedente)" },
      { seriesId: "ind:bpstat:87282", polarity: "lower_better", shortLabel: "Dívida pública (% PIB)" },
    ],
    highlightedRelations: [
      { x: "contracts:total_value", y: "ind:bpstat:12645509", note: "Contratos vs saldo das AP — correlação ecológica, não causal." },
    ],
  },
  {
    id: "seguranca",
    audience: "seguranca",
    title: "Segurança e justiça",
    rationale: "Indicadores de criminalidade e contexto macro — úteis para cruzar com despesa local e contratos de segurança.",
    indicators: [
      { seriesId: "ind:eurostat:crim_off_cat", polarity: "lower_better", shortLabel: "Offences (Eurostat)" },
      { seriesId: "ind:eurostat:crim_just_ctz", polarity: "neutral", shortLabel: "Suspects/offenders" },
      { seriesId: "ind:bpstat:5739364", polarity: "lower_better", shortLabel: "Taxa desemprego" },
    ],
    highlightedRelations: [
      { x: "contracts:total_value", y: "ind:eurostat:crim_off_cat", note: "Despesa pública vs criminalidade — apenas pista agregada." },
    ],
  },
  {
    id: "saude",
    audience: "saude",
    title: "Saúde e demografia",
    rationale: "Esperança de vida, pobreza material e despesa contratual — lente para pressões sobre o SNS e investimento público.",
    indicators: [
      { seriesId: "ind:eurostat:demo_mlexpec", polarity: "higher_better", shortLabel: "Esperança de vida" },
      { seriesId: "ind:eurostat:ilc_mddd11", polarity: "lower_better", shortLabel: "Privação material severa" },
      { seriesId: "ind:eurostat:hlth_rs_bdsrg", polarity: "higher_better", shortLabel: "Camas hospitalares (NUTS2 hist.)" },
      { seriesId: "contracts:total_value", polarity: "neutral", shortLabel: "Despesa em contratos" },
    ],
    highlightedRelations: [],
  },
];

export function getLens(id: string): Lens | undefined {
  return LENSES.find((l) => l.id === id);
}
