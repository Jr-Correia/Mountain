import { sql } from "../db/client";
import { memberYearMetaFromSpans } from "./indicator-year-spans";

/** Sinónimos de redação INE que mudam entre ondas (2001/2011/2021). */
const CENSUS_SYNONYMS: [RegExp, string][] = [
  [/local de residência/gi, "localização geográfica"],
  [/localização geográfica/gi, "localização geográfica"],
  [/escalão de encargo mensal\s*\(renda do alojamento\)/gi, "escalão do valor mensal da renda"],
  [/escalão do valor mensal da renda/gi, "escalão do valor mensal da renda"],
  [/existência de água canalizada/gi, "existência de água canalizada"],
  [/época de celebração do contrato de arrendamento/gi, "época de celebração do contrato de arrendamento"],
  [/época de construção/gi, "época de construção"],
  // Censos 2011 «famílias clássicas» → 2021 «agregados domésticos privados» (mesma métrica)
  [/nas famílias clássicas/gi, "nos agregados domésticos privados"],
  [/nos agregados\s+domésticos privados/gi, "nos agregados domésticos privados"],
  [/indivíduo desempregado na família clássica/gi, "indivíduo desempregado no agregado doméstico privado"],
  [/tipo de família clássica/gi, "tipo de agregado doméstico privado"],
  [/na família clássica/gi, "no agregado doméstico privado"],
  [/pessoas residentes/gi, "população residente"],
  [/\(com base na estrutura etária\s*-\s*censos(?:\s+\d{4})?\)/gi, "(com base na estrutura etária)"],
  [/\(com base na estrutura etária\s*-\s*censos\)/gi, "(com base na estrutura etária)"],
  [/^famílias clássicas\s*\(N\.º\)/gi, "agregados domésticos privados (N.º)"],
  [/^agregados\s+domésticos\s+privados\s*\(N\.º\)/gi, "agregados domésticos privados (N.º)"],
  [/dimensão\s*\(família clássica\)/gi, "dimensão (agregado doméstico privado)"],
  [/dimensão\s*\(agregado doméstico privado\)/gi, "dimensão (agregado doméstico privado)"],
  [/dimensão média das famílias clássicas/gi, "dimensão média dos agregados domésticos privados"],
  [/dimensão média dos agregados domésticos privados\/\s*famílias clássicas/gi, "dimensão média dos agregados domésticos privados"],
  [/interacções/gi, "interações"],
  // Republicações INE por revisão CAE (ex. Rev. 2.1 → Rev. 3)
  [/\(secção\s*-\s*cae\s+rev\.?\s*[\d.]+\)/gi, "(secção - cae)"],
  [/\(divisão\s*-\s*cae\s+rev\.?\s*[\d.]+\)/gi, "(divisão - cae)"],
  [/\(classe\s*-\s*cae\s+rev\.?\s*[\d.]+\)/gi, "(classe - cae)"],
  [/\(cae\s+rev\.?\s*[\d.]+\)/gi, "(cae)"],
  [/actividades/gi, "atividades"],
  [/\bsector\b/gi, "setor"],
];

/** Unifica vintages «Série 1998/2011/2024 - N.º/€/h/%» no título da métrica. */
function normalizeSerieUnitTags(s: string): string {
  const unit = "(n\\.º|€\\/\\s*n\\.º|€|h|%|m³\\/\\s*hab\\.|m³)";
  let out = s;
  out = out.replace(/\(série\s+desde\s+\d{4}\s*[-–]\s*/gi, "(série - ");
  out = out.replace(/\(série\s+antiga\s*[-–]\s*/gi, "(série - ");
  out = out.replace(
    new RegExp(`\\(série-?\\s*[\\d\\s\\-–—]+\\s*[-–]?\\s*${unit}\\s*\\)`, "gi"),
    "(série - $1)",
  );
  out = out.replace(/\(série\s*[-–]\s*(n\.º|€\/\s*n\.º|€|h|%)\s*\)/gi, "(série - $1)");
  return out;
}

// ~40 regex por nome × 12k+ nomes por catálogo frio — memoizado (nomes estáveis).
const normalizeMemo = new Map<string, string>();

function normalizeIndicatorName(name: string): string {
  const hit = normalizeMemo.get(name);
  if (hit !== undefined) return hit;
  const out = normalizeIndicatorNameUncached(name);
  if (normalizeMemo.size < 50_000) normalizeMemo.set(name, out);
  return out;
}

function normalizeIndicatorNameUncached(name: string): string {
  // Tronco antes de metadados INE (tema/fonte / periodicidade)
  let s = name.split(";")[0]?.trim() ?? name;
  s = s.replace(/\s*-\s*INE\b.*$/i, "").replace(/\s*-\s*Censos\s+(18|19|20)\d{2}\s*$/i, "");
  s = normalizeSerieUnitTags(s);
  // Anos de vintage no título (ex. «Intensidade de inovação (2004 - %)»)
  s = s.replace(/\(\d{4}\s*[-–]\s*([%€])\)/gi, "(- $1)");
  // Metadados de série sem unidade (ex. censos «Série 1890 - 2021»)
  s = s.replace(/\s*\(Série\s+[\d\s\-–—]+\)/gi, "");
  s = s.replace(/\s*\(Série\s+(18|19|20)\d{2}\s*-\s*(18|19|20)\d{2}\)/gi, "");
  // Republicações CAE (Rev. 2. 1, Rev. 3, intervalos B a H…)
  s = s.replace(/\(cae\s+rev\.?\s*[\d.\s]+([^)]*)\)/gi, (_, tail: string) => {
    const t = tail.trim();
    return t ? `(cae ${t})` : "(cae)";
  });
  s = s.replace(/\bcae\s+rev\.?\s*[\d.\s]+/gi, "cae");
  // Bases de índices (Base - 2000, Base 2025 - %)
  s = s.replace(/,\s*base\s*[-–]\s*\d{4}/gi, ", base");
  s = s.replace(/\(base\s*[-–]\s*\d{4}/gi, "(base");
  s = s.replace(/base\s+\d{4}\s*[-–]/gi, "base -");
  // NUTS antes de remover anos soltos (evita "(NUTS - )" quando 2013 some primeiro)
  s = s.replace(/\(NUTS\s+II\s*[-–]\s*\d{4}\)/gi, "");
  s = s.replace(/\(NUTS\s*-\s*\d{4}\)/gi, "");
  s = s.replace(/\(NUTS\s*-\s*(18|19|20)\d{2}\)/gi, "");
  s = s.replace(/\(NUTS\s*-\s*(18|19|20)\d{2}\s*-\s*(18|19|20)\d{2}\)/gi, "");
  s = s.replace(/\(Cidade,\s*NUTS\s*-\s*\d{4}\)/gi, "(Cidade)");
  s = s.replace(/NUTS\s*-\s*\d{4}/gi, "");
  s = s.replace(/NUTS\s+(18|19|20)\d{2}/gi, "");
  s = s.replace(/\(nuts\s*-\s*\)/gi, "");
  // À data dos censos — ano primeiro (evita "(à data dos censos )" órfão)
  s = s.replace(/\(à data dos censos\s*(18|19|20)\d{2}\s*\)/gi, "à data dos censos");
  s = s.replace(/à data dos censos\s*\[?\s*(18|19|20)\d{2}\s*\]?/gi, "à data dos censos");
  s = s.replace(/\s*\[?\s*(18|19|20)\d{2}\s*\]?/g, "");
  s = s.replace(/\(\s*à data dos censos\s*\)/gi, "à data dos censos");
  s = s.replace(/localização geográfica\s*\(\s*à data dos censos\s*\)/gi, "localização geográfica à data dos censos");
  s = s.replace(/agregados\s{2,}domésticos/gi, "agregados domésticos");
  s = s.replace(/\(freguesia\s*-\s*à data dos censos\)/gi, "à data dos censos");
  s = s.replace(/\(município\s*-\s*à data dos censos\)/gi, "à data dos censos");
  s = s.replace(
    /localização geográfica\s+ou\s+destino\s*\(município\s*-\s*à data dos censos\)/gi,
    "localização geográfica ou destino à data dos censos",
  );
  s = s.replace(/taxa de variação dos alojamentos familiares\s+\d{4}\s*-\s*\d{4}/gi, "taxa de variação dos alojamentos familiares");
  s = s.replace(/taxa de variação dos agregados domésticos privados\s*-\s*/gi, "taxa de variação dos agregados domésticos privados ");
  for (const [re, rep] of CENSUS_SYNONYMS) s = s.replace(re, rep);
  s = s.replace(/lugar\s*\(censitário\s*-\s*\)/gi, "lugar censitário");
  s = s.replace(/\(censitário\s*-\s*\)/gi, "");
  s = s.replace(/\(\s*-\s*geografia\s*\)/gi, "");
  s = s.replace(/série\s*--/gi, "");
  s = s.replace(/\(\s*-\s*município\s*\)/gi, "(município)");
  s = s.replace(/\(\s*-\s*\)/g, "");
  s = s.replace(/\s+\)/g, ")");
  s = s.replace(/\s+-\s*$/g, "");
  s = s.replace(/recenseamento da população e habitação\s*-?\s*censos\s*/gi, "");
  s = s.replace(/\s*,\s*/g, ", ");
  return s.replace(/\s+/g, " ").trim();
}

/** Chave de agrupamento: mesma métrica em variantes INE (censos, vintages NUTS, republicações). */
export function indicatorFamilyKey(name: string): string {
  return normalizeIndicatorName(name).toLowerCase();
}

/** Rótulo de catálogo sem anos de censos nem ruído de série/NUTS. */
export function indicatorFamilyLabel(name: string): string {
  const s = normalizeIndicatorName(name);
  return s || name;
}

/** Rótulo legível para humanos (capitalização). */
export function indicatorDisplayLabel(name: string): string {
  const s = indicatorFamilyLabel(name);
  if (!s) return name;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export type FamilyKind = "census" | "vintage";

export function familyKindFromName(name: string): FamilyKind | null {
  if (isCensusFamilyCandidate(name)) return "census";
  if (/localização geográfica|local de residência/i.test(name)) return "vintage";
  return null;
}

/** Indicador provável de ondas decenais (censos / recenseamento / decenal). */
export function isCensusFamilyCandidate(name: string): boolean {
  return /censos|recenseamento|decenal|à data dos censos/i.test(name);
}

/** Anos-tipo censos: terminam em 1 (2001, 2011, 2021…). */
export function isCensusWaveYear(year: number): boolean {
  return year >= 1800 && year % 10 === 1;
}

const FAMILY_SUFFIX = "@family";

export function isFamilyFieldId(id: string): boolean {
  const base = id.split("|")[0] ?? id;
  return base.endsWith(FAMILY_SUFFIX);
}

export function encodeFamilyFieldId(baseIndField: string): string {
  const core = baseIndField.split("|")[0]!;
  if (core.endsWith(FAMILY_SUFFIX)) return baseIndField;
  return baseIndField.replace(core, `${core}${FAMILY_SUFFIX}`);
}

export function stripFamilyFromBaseId(baseId: string): { core: string; family: boolean } {
  if (baseId.endsWith(FAMILY_SUFFIX)) {
    return { core: baseId.slice(0, -FAMILY_SUFFIX.length), family: true };
  }
  return { core: baseId, family: false };
}

let familyIndexCache: Map<string, string[]> | null = null;
let familyKeyByIdCache: Map<string, string> | null = null;

type WaveDedupeContext = {
  nameById: Map<string, string>;
  waveYearById: Map<string, number>;
};

async function loadWaveDedupeContext(ids: string[]): Promise<WaveDedupeContext> {
  if (ids.length === 0) return { nameById: new Map(), waveYearById: new Map() };
  const unique = [...new Set(ids)];
  const names = await sql<{ id: string; name: string }[]>`
    SELECT id, name FROM indicators WHERE id = ANY(${unique})`;
  const nameById = new Map(names.map((r) => [r.id, r.name]));
  const dbWaves = await sql<{ indicator_id: string; wave_year: number | null }[]>`
    SELECT indicator_id, wave_year FROM indicator_family_members WHERE indicator_id = ANY(${unique})`;
  const waveYearById = new Map<string, number>();
  for (const r of dbWaves) {
    if (r.wave_year != null) waveYearById.set(r.indicator_id, r.wave_year);
  }
  const spanMeta = await memberYearMetaFromSpans(unique);
  const spanById = new Map(
    [...spanMeta.entries()].map(([id, m]) => [id, { indicator_id: id, y0: m.y0, y1: m.y1 }]),
  );
  for (const [id, m] of spanMeta) {
    if (!waveYearById.has(id)) waveYearById.set(id, m.y0 ?? 0);
  }
  for (const id of unique) {
    if (waveYearById.has(id) && (waveYearById.get(id) ?? 0) > 0) continue;
    const fromSerie = serieWaveYearFromName(nameById.get(id) ?? "");
    if (fromSerie != null) waveYearById.set(id, fromSerie);
  }
  for (const id of unique) {
    if (waveYearById.has(id) && (waveYearById.get(id) ?? 0) > 0) continue;
    const fromName = censusWaveYearFromName(nameById.get(id) ?? "");
    if (fromName != null) waveYearById.set(id, fromName);
  }
  // Republicações com mesmo início mas extensões diferentes (Série 2011…2015/2020/2025)
  const byStart = new Map<number, string[]>();
  for (const id of unique) {
    const y0 = spanById.get(id)?.y0;
    if (y0 == null || y0 === 0) continue;
    const g = byStart.get(y0) ?? [];
    g.push(id);
    byStart.set(y0, g);
  }
  for (const [, group] of byStart) {
    if (group.length < 2) continue;
    const endYears = group.map((id) => spanById.get(id)?.y1 ?? 0);
    if (new Set(endYears).size < 2) continue;
    for (const id of group) {
      const y1 = spanById.get(id)?.y1;
      if (y1 && y1 > 0) waveYearById.set(id, y1);
    }
  }
  return { nameById, waveYearById };
}

function dedupeMembersByWaveWithContext(ids: string[], ctx: WaveDedupeContext): string[] {
  const byWave = new Map<number, string>();
  for (const id of [...ids].sort((a, b) => (ctx.waveYearById.get(a) ?? 0) - (ctx.waveYearById.get(b) ?? 0))) {
    const wave = ctx.waveYearById.get(id);
    if (wave == null || wave === 0) continue;
    if (!byWave.has(wave)) byWave.set(wave, id);
  }
  return [...byWave.entries()].sort((a, b) => a[0] - b[0]).map(([, id]) => id);
}

async function batchDedupeMembersByWave(
  families: Iterable<[string, string[]]>,
): Promise<Map<string, string[]>> {
  const allIds = new Set<string>();
  for (const [, ids] of families) ids.forEach((id) => allIds.add(id));
  const ctx = await loadWaveDedupeContext([...allIds]);
  const out = new Map<string, string[]>();
  for (const [fkey, ids] of families) out.set(fkey, dedupeMembersByWaveWithContext(ids, ctx));
  return out;
}

function familySpanFromDeduped(
  ids: string[],
  meta: Map<string, { y0: number; y1: number; years: number }>,
): FamilySpan {
  let from: number | null = null;
  let to: number | null = null;
  const distinctYears = new Set<number>();
  let waves = 0;
  for (const id of ids) {
    const m = meta.get(id);
    if (!m || m.years === 0) continue;
    waves++;
    if (from == null || m.y0 < from) from = m.y0;
    if (to == null || m.y1 > to) to = m.y1;
    if (m.y0 === m.y1) distinctYears.add(m.y0);
    else {
      for (let y = m.y0; y <= m.y1; y++) distinctYears.add(y);
    }
  }
  return { from, to, years: distinctYears.size, waves };
}

/** Inclui variantes INE (NUTS, republicações) com a mesma chave normalizada. */
async function expandFamilyIndexWithKeyVariants(index: Map<string, string[]>): Promise<void> {
  if (index.size === 0) return;
  const familyKeys = new Set(index.keys());
  const rows = await sql<{ id: string; name: string }[]>`
    SELECT id, name FROM indicators WHERE source = 'INE'`;
  for (const r of rows) {
    const k = indicatorFamilyKey(r.name);
    if (!familyKeys.has(k)) continue;
    const list = index.get(k)!;
    if (!list.includes(r.id)) list.push(r.id);
  }
}

async function loadFamilyIndexFromDb(): Promise<Map<string, string[]> | null> {
  const members = await sql<{ family_key: string; indicator_id: string }[]>`
    SELECT m.family_key, m.indicator_id
    FROM indicator_family_members m
    JOIN indicator_families f ON f.key = m.family_key
    WHERE f.wave_count >= 2
    ORDER BY m.family_key, m.wave_year NULLS LAST`;
  if (members.length === 0) return null;
  const byKey = new Map<string, string[]>();
  for (const r of members) {
    const list = byKey.get(r.family_key) ?? [];
    list.push(r.indicator_id);
    byKey.set(r.family_key, list);
  }
  await expandFamilyIndexWithKeyVariants(byKey);
  return byKey;
}

/** Família = mesma métrica com histórico em indicadores separados (cada um ≈ um ano/onda). */
function isMetricFamilyEligible(
  memberIds: string[],
  nameById: Map<string, string>,
  meta: Map<string, { y0: number; y1: number; years: number }>,
): boolean {
  if (memberIds.length < 2) return false;
  if (memberIds.some((id) => isCensusFamilyCandidate(nameById.get(id) ?? ""))) return true;
  const primaryYears = new Set<number>();
  let snapshotMembers = 0;
  const vintageStarts = new Set<number>();
  let multiYearMembers = 0;
  for (const id of memberIds) {
    const m = meta.get(id);
    if (!m || m.years === 0) continue;
    vintageStarts.add(m.y0);
    if (m.years >= 2) multiYearMembers++;
    if (m.years <= 2) {
      snapshotMembers++;
      primaryYears.add(m.y0);
    }
  }
  if (snapshotMembers >= 2 && primaryYears.size >= 2) return true;
  // Séries anuais republicadas (ex. CAE Rev. 2.1 2002–2007 + Rev. 3 2008–2023)
  if (vintageStarts.size >= 2 && multiYearMembers >= 1) {
    const span = familySpanFromDeduped(memberIds, meta);
    if (span.years >= 3) return true;
  }
  // Mesma série INE republicada com extensões temporais diferentes
  if (multiYearMembers >= 2) {
    const endYears = new Set<number>();
    for (const id of memberIds) {
      const m = meta.get(id);
      if (m && m.years >= 2) endYears.add(m.y1);
    }
    if (endYears.size >= 2) {
      const span = familySpanFromDeduped(memberIds, meta);
      if (span.years >= 5) return true;
    }
  }
  return false;
}

/** Constrói índice global de famílias (censos + métricas INE republicadas por vintage). */
export async function buildFamilyIndex(): Promise<Map<string, string[]>> {
  const rows = await sql<{ id: string; name: string }[]>`
    SELECT id, name FROM indicators WHERE source = 'INE'`;
  const byKey = new Map<string, string[]>();
  const nameById = new Map<string, string>();
  for (const r of rows) {
    nameById.set(r.id, r.name);
    const k = indicatorFamilyKey(r.name);
    const list = byKey.get(k) ?? [];
    list.push(r.id);
    byKey.set(k, list);
  }
  const candidates = [...byKey.entries()].filter(([, ids]) => ids.length >= 2);
  const allIds = candidates.flatMap(([, ids]) => ids);
  const meta = await memberYearMeta(allIds);
  const out = new Map<string, string[]>();
  for (const [k, ids] of candidates) {
    const deduped = await dedupeMembersByWave(ids);
    if (deduped.length < 2) continue;
    if (!isMetricFamilyEligible(deduped, nameById, meta)) continue;
    out.set(k, deduped);
  }
  await expandFamilyIndexWithKeyVariants(out);
  return out;
}

async function loadFamilyIndexComputed(): Promise<Map<string, string[]>> {
  return buildFamilyIndex();
}

async function loadFamilyIndex(): Promise<Map<string, string[]>> {
  if (familyIndexCache) return familyIndexCache;
  const fromDb = await loadFamilyIndexFromDb();
  if (fromDb && fromDb.size > 0) {
    familyIndexCache = fromDb;
    return familyIndexCache;
  }
  familyIndexCache = await loadFamilyIndexComputed();
  return familyIndexCache;
}

export function clearFamilyIndexCache(): void {
  familyIndexCache = null;
  familyKeyByIdCache = null;
}

/** Devolve `ind:ine:xxx@family` se o indicador pertence a uma família de censos. */
export async function familyFieldIdForIndicator(indicatorId: string): Promise<string | null> {
  const members = await familyMembersForIndicator(indicatorId);
  if (members.length < 2) return null;
  const deduped = await dedupeMembersByWave(members);
  if (deduped.length < 2) return null;
  return `ind:${deduped[deduped.length - 1]!}@family`;
}

export async function familyMembersForIndicator(indicatorId: string): Promise<string[]> {
  const [row] = await sql<{ name: string }[]>`SELECT name FROM indicators WHERE id = ${indicatorId}`;
  if (!row) return [indicatorId];
  const key = indicatorFamilyKey(row.name);
  const index = await loadFamilyIndex();
  const members = index.get(key);
  if (!members || members.length < 2) return [indicatorId];
  return await sortMembersByCensusYear(members);
}

/** Ano de vintage «Série 1998/2011/2021» inferido do nome INE. */
export function serieWaveYearFromName(name: string): number | null {
  if (/série\s+antiga/i.test(name)) return 1990;
  const desde = name.match(/série\s+desde\s+((?:18|19|20)\d{2})/i);
  if (desde) return parseInt(desde[1]!, 10);
  const m = name.match(/série\s*[-–]?\s*((?:18|19|20)\d{2})/i);
  if (m) return parseInt(m[1]!, 10);
  return null;
}

/** Ano de onda censual inferido do nome INE (fallback quando não há valores na BD). */
export function censusWaveYearFromName(name: string): number | null {
  const patterns = [
    /censos\s+(18|19|20)\d{2}/i,
    /à data dos censos\s*\[?\s*((18|19|20)\d{2})\s*\]?/i,
    /\(à data dos censos\s*((18|19|20)\d{2})\)/i,
    /recenseamento\s+(18|19|20)\d{2}/i,
  ];
  for (const re of patterns) {
    const m = name.match(re);
    if (m) {
      const y = parseInt(m[1]!, 10);
      if (y >= 1800 && y % 10 === 1) return y;
    }
  }
  return null;
}

/** Uma variante INE por onda (2001, 2011, 2021…) — evita duplicar NUTS 2013/2024 da mesma onda. */
async function dedupeMembersByWave(ids: string[]): Promise<string[]> {
  const ctx = await loadWaveDedupeContext(ids);
  return dedupeMembersByWaveWithContext(ids, ctx);
}

/** Dedupe partilhado + anos de onda — para scripts que persistem famílias (rebuild). */
export async function dedupeMembersWithWaves(
  ids: string[],
): Promise<{ deduped: string[]; waveYearById: Map<string, number> }> {
  const ctx = await loadWaveDedupeContext(ids);
  return { deduped: dedupeMembersByWaveWithContext(ids, ctx), waveYearById: ctx.waveYearById };
}

async function sortMembersByCensusYear(ids: string[]): Promise<string[]> {
  return dedupeMembersByWave(ids);
}

export interface FamilySpan {
  from: number | null;
  to: number | null;
  years: number;
  waves: number;
}

export interface IndicatorFamilyGroup {
  key: string;
  memberIds: string[];
  anchorId: string;
  label: string;
  unit: string | null;
  source: string;
  theme: string | null;
  span?: FamilySpan;
}

async function memberYearMeta(ids: string[]): Promise<Map<string, { y0: number; y1: number; years: number }>> {
  return memberYearMetaFromSpans(ids);
}

/** Intervalo temporal fundido de uma família (ondas de censos). */
export async function familySpanForMembers(memberIds: string[]): Promise<FamilySpan> {
  const deduped = await dedupeMembersByWave(memberIds);
  const ids = deduped.length > 0 ? deduped : memberIds;
  const meta = await memberYearMeta(ids);
  return familySpanFromDeduped(ids, meta);
}

function looksLikeCensusWaves(
  members: { id: string; name: string }[],
  meta: Map<string, { y0: number; y1: number; years: number }>,
): boolean {
  const waveYears: number[] = [];
  for (const m of members) {
    const s = meta.get(m.id);
    if (!s || s.years === 0) continue;
    if (s.years <= 2) waveYears.push(s.y0);
  }
  const censusWaves = waveYears.filter(isCensusWaveYear);
  return censusWaves.length >= 2 && new Set(censusWaves).size >= 2;
}

export function groupIndicatorRows(
  rows: { id: string; name: string; unit: string | null; source: string; theme: string | null }[],
  meta?: Map<string, { y0: number; y1: number; years: number }>,
): { families: IndicatorFamilyGroup[]; singles: typeof rows } {
  const byKey = new Map<string, typeof rows>();
  const singles: typeof rows = [];
  for (const r of rows) {
    const k = indicatorFamilyKey(r.name);
    if (!isCensusFamilyCandidate(r.name)) {
      singles.push(r);
      continue;
    }
    const list = byKey.get(k) ?? [];
    list.push(r);
    byKey.set(k, list);
  }
  const families: IndicatorFamilyGroup[] = [];
  for (const [key, members] of byKey) {
    const eligible = members.length >= 2
      && (members.some((m) => isCensusFamilyCandidate(m.name))
        || (meta != null && looksLikeCensusWaves(members, meta)));
    if (!eligible) {
      singles.push(...members);
      continue;
    }
    const sorted = [...members].sort((a, b) => a.name.localeCompare(b.name));
    const anchor = sorted[sorted.length - 1]!;
    families.push({
      key,
      memberIds: sorted.map((m) => m.id),
      anchorId: anchor.id,
      label: indicatorFamilyLabel(anchor.name),
      unit: anchor.unit,
      source: anchor.source,
      theme: anchor.theme,
    });
  }
  families.sort((a, b) => a.label.localeCompare(b.label));
  singles.sort((a, b) => a.name.localeCompare(b.name));
  return { families, singles };
}

async function ensureFamilyKeyByIdCache(): Promise<Map<string, string>> {
  if (familyKeyByIdCache) return familyKeyByIdCache;
  const index = await loadFamilyIndex();
  const out = new Map<string, string>();
  for (const [key, ids] of index) {
    for (const id of ids) out.set(id, key);
  }
  const allIne = await sql<{ id: string; name: string }[]>`
    SELECT id, name FROM indicators WHERE source = 'INE'`;
  for (const r of allIne) {
    if (out.has(r.id)) continue;
    const k = indicatorFamilyKey(r.name);
    if (index.has(k)) out.set(r.id, k);
  }
  familyKeyByIdCache = out;
  return out;
}

/** Índice inverso: id → chave de família (inclui variantes NUTS da mesma onda). */
export async function familyKeyByIndicatorId(): Promise<Map<string, string>> {
  return ensureFamilyKeyByIdCache();
}

/** Expande linhas do catálogo com todos os membros de família (para agrupar entre temas). */
export async function expandIndicatorRowsWithFamilyMembers<
  T extends { id: string; name: string; unit: string | null; source: string; theme: string | null },
>(rows: T[]): Promise<T[]> {
  if (rows.length === 0) return rows;
  const have = new Set(rows.map((r) => r.id));
  const index = await loadFamilyIndex();
  const need = new Set<string>();
  for (const r of rows) {
    const fkey = indicatorFamilyKey(r.name);
    for (const id of index.get(fkey) ?? []) need.add(id);
  }
  const missing = [...need].filter((id) => !have.has(id));
  if (missing.length === 0) return rows;
  const extra = await sql<T[]>`
    SELECT id, name, unit, source, theme FROM indicators WHERE id = ANY(${missing})`;
  return [...rows, ...extra];
}

export async function groupIndicatorRowsWithSpans(
  rows: { id: string; name: string; unit: string | null; source: string; theme: string | null }[],
): Promise<{ families: IndicatorFamilyGroup[]; singles: typeof rows }> {
  const rowById = new Map(rows.map((r) => [r.id, r]));
  const rowIds = new Set(rows.map((r) => r.id));
  const index = await loadFamilyIndex();
  const consumed = new Set<string>();
  const families: IndicatorFamilyGroup[] = [];
  const weakSingles: typeof rows = [];

  const inScopeFamilies: [string, string[]][] = [];
  for (const [fkey, memberIds] of index) {
    if (memberIds.some((id) => rowIds.has(id))) inScopeFamilies.push([fkey, memberIds]);
  }
  const dedupedByFamily = await batchDedupeMembersByWave(inScopeFamilies);
  const allDedupedIds = [...new Set([...dedupedByFamily.values()].flat())];
  const meta = await memberYearMeta(allDedupedIds);

  const missingAnchors = [...new Set(
    inScopeFamilies
      .map(([fkey]) => dedupedByFamily.get(fkey)?.at(-1))
      .filter((id): id is string => !!id && !rowById.has(id)),
  )];
  const anchorRows = missingAnchors.length
    ? new Map((await sql<{ id: string; name: string; unit: string | null; source: string; theme: string | null }[]>`
        SELECT id, name, unit, source, theme FROM indicators WHERE id = ANY(${missingAnchors})`)
        .map((r) => [r.id, r]))
    : new Map<string, { name: string; unit: string | null; source: string; theme: string | null }>();

  for (const [fkey, memberIds] of inScopeFamilies) {
    const inScope = memberIds.filter((id) => rowIds.has(id));
    const deduped = dedupedByFamily.get(fkey) ?? [];
    if (deduped.length < 2) {
      const pickId = inScope.find((id) => deduped.includes(id)) ?? inScope[inScope.length - 1]!;
      const row = rowById.get(pickId);
      if (row) weakSingles.push(row);
      for (const id of memberIds) consumed.add(id);
      continue;
    }
    const anchorId = deduped[deduped.length - 1]!;
    const anchorRow = rowById.get(anchorId) ?? anchorRows.get(anchorId);
    if (!anchorRow) continue;
    const span = familySpanFromDeduped(deduped, meta);
    if (span.waves < 2) {
      const pickId = inScope.find((id) => id === anchorId) ?? inScope[inScope.length - 1]!;
      const row = rowById.get(pickId);
      if (row) weakSingles.push(row);
      for (const id of memberIds) consumed.add(id);
      continue;
    }
    const scopeTheme =
      inScope.map((id) => rowById.get(id)?.theme).find((t) => t != null && t !== "") ?? anchorRow.theme;
    families.push({
      key: fkey,
      memberIds: deduped,
      anchorId,
      label: indicatorDisplayLabel(anchorRow.name),
      unit: anchorRow.unit,
      source: anchorRow.source,
      theme: scopeTheme,
      span,
    });
    for (const id of memberIds) consumed.add(id);
  }

  let singles = [
    ...weakSingles,
    ...rows.filter((r) => !consumed.has(r.id)),
  ];
  singles = collapseSinglesByKey(singles);

  families.sort((a, b) => a.label.localeCompare(b.label));
  singles.sort((a, b) => indicatorDisplayLabel(a.name).localeCompare(indicatorDisplayLabel(b.name)));
  return { families, singles };
}

/** Várias variantes INE (NUTS) da mesma métrica → uma entrada no catálogo. */
function collapseSinglesByKey(
  rows: { id: string; name: string; unit: string | null; source: string; theme: string | null }[],
): typeof rows {
  const byKey = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = indicatorFamilyKey(r.name);
    const list = byKey.get(k) ?? [];
    list.push(r);
    byKey.set(k, list);
  }
  const out: typeof rows = [];
  for (const [, members] of byKey) {
    if (members.length === 1) {
      out.push(members[0]!);
      continue;
    }
    const sorted = [...members].sort((a, b) => b.id.localeCompare(a.id));
    out.push(sorted[0]!);
  }
  return out;
}
