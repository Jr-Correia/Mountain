export * from "./types/maven";

export interface Contract {
  id: string;
  source?: string;
  publicationDate: string | null;
  signingDate?: string | null;
  procedureType: string | null;
  contractType?: string | null;
  contractingAuthority: string | null;
  contractingAuthorityNif?: string | null;
  contractor: string | null;
  contractorNif?: string | null;
  objectDescription: string | null;
  cpv?: string | null;
  valueEur: number | null;
  executionLocation?: string | null;
  raw?: unknown;
}
export interface SearchResult { items: Contract[]; total: number; limit: number; offset: number; }
export interface ProcedureStat { procedure_type: string; count: number; total_value: number; }

export interface Entity {
  id: string;
  nif: string | null;
  name: string;
  countryCode: string | null;
  country: string | null;
  numContracts: number;
  asContractorCount: number;
  asContractorValue: number;
  asAuthorityCount: number;
  asAuthorityValue: number;
  source?: string;
}
export interface EntityResult { items: Entity[]; total: number; limit: number; offset: number; }
export interface YearBucket { year: number; count: number; value: number; }
export interface EntityContracts {
  entity: Entity;
  contracts: Contract[];
  total: number;
  limit: number;
  offset: number;
  buckets?: YearBucket[];
}

export interface Strategy {
  type: string;
  label: string;
  hypothesis: string;
  rule: string;
  strength: "alto" | "medio" | "exploratorio";
}
export interface IngestStatus {
  coverage: { byYear: { year: number; count: number; total_value: number }[]; total: number; withoutDate: number };
  entities: { total: number; with_nif: number; authorities: number; contractors: number };
  runs: { id: number; source: string; started_at: string; finished_at: string | null; records_seen: number; records_upserted: number; status: string; error: string | null }[];
}

export type SignalType = "fracionamento" | "concentracao" | "predominancia_ajuste" | "perto_limite";
export type Severity = "alto" | "medio" | "baixo";
export interface Signal {
  id: string;
  type: SignalType;
  severity: Severity;
  score: number;
  title: string;
  description: string;
  authority: string | null;
  contractor: string | null;
  contractCount: number;
  totalValue: number;
  contractIds?: string[]; // omitido nas listas; carregado on-demand via /signals/contracts
}

export type LeadKind =
  | "sancao" | "ted" | "lei" | "subsidio" | "media" | "interesses" | "certificada" | "eleito";
export interface Lead {
  id: string;
  kind: LeadKind;
  severity: Severity;
  score: number;
  title: string;
  entityId: string;
  entityName: string;
  nif: string | null;
  matched: string;
  source: string; // OpenSanctions | TED | GLEIF
  similarity: number | null;
  exposure: number;
  detail: string;
  url: string | null;
  verdict?: "provavel" | "coincidencia" | "incerto" | null;
  confidence?: number | null;
  reasoning?: string | null;
}
export interface LeadSummary { kind: LeadKind; count: number; exposure: number; }

export interface GraphNode {
  id: string;
  label: string;
  type: "empresa" | "entidade";
  value: number;
  count: number;
  flagged: boolean;
  signalTypes?: string[];
}
export interface GraphLink { source: string; target: string; value: number; count: number; flagged: boolean; }
export interface Graph { nodes: GraphNode[]; links: GraphLink[]; }

export interface MunicipalityImpact {
  name: string;
  population: number;
  unemployment: number;
  purchasingPower: number;
  region: string | null;
  totalSpending: number;
  perCapita: number;
  contractCount: number;
  ajusteShare: number;
  signalCount: number;
  tensionIndex: number;
}
export interface ForecastPoint { month: string; value: number; kind: "history" | "forecast"; }

export interface Coalition {
  id: string;
  contractors: string[];
  authorities: string[];
  contractorCount: number;
  authorityCount: number;
  totalValue: number;
  contractCount: number;
  flaggedCount: number;
  score: number;
}

export interface EventRecord {
  id: string;
  source: string;
  type: string;
  title: string;
  description: string | null;
  severity: string | null;
  lat: number | null;
  lng: number | null;
  region: string | null;
  occurredAt: string | null;
  url: string | null;
}
export interface EventStat { type: string; count: number; latest: string | null; }

export interface Indicator {
  id: string;
  source: string;
  code: string;
  name: string;
  theme: string | null;
  unit: string | null;
  geoLevel: string | null;
  periodicity: string | null;
  sourceUrl: string | null;
  lastPeriod: string | null;
}
export interface IndicatorValueRow {
  region_code: string;
  region: string | null;
  period: string;
  period_year: number | null;
  category: string;
  value: number | null;
}
export interface IndicatorSeries { indicator: Indicator; values: IndicatorValueRow[]; }
export interface IndicatorTheme { theme: string; count: number; }
export interface MunicipioCross {
  concelho: string;
  crimeRate: number | null;
  crimeYear: number | null;
  contractCount: number;
  contractTotal: number;
  ajustePct: number;
  signalCount: number;
  flag: boolean;
}

export interface CountrySerie {
  id: string; label: string; unit: string | null; source: string;
  points: { year: number; value: number }[]; span: { from: number | null; to: number | null };
}
export interface RelateResult {
  x: { id: string; label: string }; y: { id: string; label: string };
  correlate: {
    verdict: "valido" | "espuria" | "insuficiente";
    n: number; nEff: number; rLevels: number | null; rDiff: number | null;
    ciDiff: [number, number] | null; spearmanDiff: number | null; spearmanOk: boolean;
    dwLevels: number | null; adf: { x: boolean; y: boolean }; avisos: string[];
  };
  aligned: { year: number; x: number; y: number }[];
  alignedDiff: { dx: number; dy: number }[];
  sources: { kind: string; id: string; label: string }[];
}

export interface LensSummary {
  id: string; audience: string; title: string; rationale: string; indicatorCount: number;
}
export type KpiSignal = "green" | "red" | "gray";
export interface KpiRow {
  seriesId: string; label: string; unit: string | null; source: string;
  year: number | null; value: number | null; prevYear: number | null; prevValue: number | null;
  delta: number | null; deltaPct: number | null;
  polarity: "higher_better" | "lower_better" | "neutral"; signal: KpiSignal; spanYears: number;
}
export interface LensKpiResult {
  lens: { id: string; title: string; audience: string; rationale: string };
  kpis: KpiRow[];
  okrs: OkrRow[];
  highlightedRelations: { x: string; y: string; note: string }[];
}
export type OkrStatus = "on_track" | "off_track" | "no_target" | "no_value";
export interface OkrRow {
  seriesId: string;
  targetValue: number | null;
  targetYear: number | null;
  targetKind: string | null;
  sourceUrl: string | null;
  progressPct: number | null;
  gap: number | null;
  status: OkrStatus;
}

export interface WorkbenchFieldRef {
  id: string; label: string; unit: string | null; source: string; group: string;
  sliceLabel?: string;
  censusFamily?: boolean;
  familyKind?: "census" | "vintage" | null;
  familySpan?: { from: number | null; to: number | null; years: number; waves: number };
}
export interface WorkbenchIndicatorSlice {
  region_code: string; category: string; label: string;
  years: number; from: number | null; to: number | null;
}
export interface WorkbenchSliceInfo {
  slices: WorkbenchIndicatorSlice[];
  groups: {
    primary: WorkbenchIndicatorSlice | null;
    byCategory: WorkbenchIndicatorSlice[];
    byRegion: WorkbenchIndicatorSlice[];
  };
}
export interface WorkbenchMunicipio {
  geocod: string;
  municipio: string;
  distrito: string;
}
export interface WorkbenchComposeResult {
  geo: "pais" | "muni";
  geocod: string | null;
  municipio: string | null;
  series: CountrySerie[];
  aligned: { year: number; [key: string]: number | null }[];
  resolvedIds?: string[];
}
export interface WorkbenchMeshEdge {
  x: string; y: string; xLabel: string; yLabel: string;
  rDiff: number | null; verdict: string;
}
export interface WorkbenchMeshResult {
  nodes: { id: string; label: string }[];
  edges: WorkbenchMeshEdge[];
}

export interface DiscoveryRow {
  id: string; x_id: string; y_id: string;
  n_obs: number | null; r_diff: number | null; p_value: number | null; q_value: number | null;
  correlate_verdict: string | null; status: string; surprise?: number;
  result?: { xLabel?: string; yLabel?: string; xSource?: string; ySource?: string; avisos?: string[] };
}

// ── Mountain Foundry (SP1): ontologia + objetos ─────────────────────────────
export interface OntoPropMeta {
  name: string; label: string; type: "text" | "number" | "date" | "json";
  unit: string | null; filter: string[]; sortable: boolean;
}
export interface OntoLinkMeta {
  id: string; kind: "exato" | "derivado" | "provavel";
  state: "ativo" | "experimental" | "bloqueado";
  direction: string; label: string; otherType: string; coverage: string | null;
}
export interface OntoTypeMeta {
  id: string; label: string; labelPlural: string; icon: string | null;
  titleProp: string; subtitleProp: string | null;
  defaultSort: { prop: string; dir: string };
  approxRows: number | null;
  props: OntoPropMeta[];
  links: OntoLinkMeta[];
}
export interface Ontology {
  version: string;
  boot: { ok: boolean; problems: string[] } | null;
  types: OntoTypeMeta[];
}
export interface FoundryObject {
  type: string; id: string; title: string; subtitle: string | null;
  props: Record<string, unknown>;
}
export interface FoundryObjectList { items: FoundryObject[]; nextCursor?: string }
export interface FoundryLinkSection {
  id: string; kind: string; state: string; label: string; direction: string;
  coverage: string | null; count: number | null;
  buckets: { year: number; n: number }[] | null;
  preview: { type: string; id: string; title: string; subtitle: string | null }[] | null;
}
export interface FoundryObjectDetail {
  object: FoundryObject & { propsMeta: { name: string; label: string; type: string; unit?: string }[] };
  links: FoundryLinkSection[];
}
