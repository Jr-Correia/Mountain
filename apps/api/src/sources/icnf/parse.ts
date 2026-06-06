/**
 * Parser puro do conector ICNF — Áreas Ardidas (cartografia nacional desde 1975).
 *
 * Fonte: Instituto da Conservação da Natureza e das Florestas (ICNF), divulgada
 * em dados.gov.pt (dataset "Áreas ardidas (desde 1975)") através do serviço WFS
 * público https://si.icnf.pt/wfs/areas_ardidas (camadas BDG:ardida_<ano>). A
 * cartografia é publicada em conformidade com o n.º 5 do art.º 2.º do
 * Decreto-Lei n.º 124/2006, na redação do DL 17/2009.
 *
 * O WFS expõe uma FeatureCollection GeoJSON por camada. Há DOIS esquemas:
 *
 *  1) Per-fire (camadas anuais, 2009→atual) — um polígono por incêndio com
 *     atributos ricos: Cod_SGIF/Cod_ANEPC (id da ocorrência), DH_Inicio/DH_Fim
 *     (datas ISO), PI_DICOFRE (geocod), PI_Conc (concelho), PI_Distrit, PI_Freg,
 *     PI_NUTS3, Causa_Cod/Causa_Tipo/Causa_Desc (causa) e AreaHaSIG (área ardida).
 *
 *  2) Agregado (camadas históricas 1975-1989 / 1990-1999 / 2000-2008) — esquema
 *     mínimo: apenas { Ano, AreaHaSIG }. Sem concelho/causa/data exata.
 *
 * O parser tolera ambos: emite sempre um EventBurnRecord (incêndio histórico) e
 * preenche municipality/occurredAt/cause apenas quando presentes. 100% puro:
 * sem IO, sem BD, sem rede. Importa só tipos e parseNum.
 */

import { parseNum } from "../../utils/parse-num";

/** Propriedades cruas de uma feature de área ardida (per-fire OU agregado). */
export interface IcnfFireProperties {
  Cod_SGIF?: string | number | null;
  Cod_ANEPC?: string | number | null;
  Ano?: number | string | null;
  DH_Inicio?: string | null;
  DH_1Interv?: string | null;
  DH_Fim?: string | null;
  Duracao_m?: number | null;
  PI_DICOFRE?: string | number | null;
  PI_NUTS3?: string | null;
  PI_Distrit?: string | null;
  PI_Conc?: string | null;
  PI_Freg?: string | null;
  PI_Local?: string | null;
  Causa_Cod?: string | number | null;
  Causa_Tipo?: string | null;
  Causa_Desc?: string | null;
  AreaHaSIG?: number | string | null;
  AreaHaSGIF?: number | string | null;
  AreaHaPov?: number | string | null;
  AreaHaMato?: number | string | null;
  AreaHaAgri?: number | string | null;
  Edicao?: string | null;
  [k: string]: unknown;
}

export interface IcnfGeoJsonGeometry {
  type: string;
  coordinates: unknown;
}

export interface IcnfFeature {
  type?: string;
  id?: string;
  properties?: IcnfFireProperties | null;
  geometry?: IcnfGeoJsonGeometry | null;
}

export interface IcnfFeatureCollection {
  type?: string;
  features?: IcnfFeature[];
  numberMatched?: number;
  numberReturned?: number;
}

/**
 * Registo normalizado de uma área ardida, pronto para upsert na tabela `events`
 * (type=incêndio, historic=true, metric_value=ha, metric_unit=ha). Espelha as
 * colunas de hazards (007_hazards.sql): municipality/district/metric_*.
 */
export interface EventBurnRecord {
  id: string;                  // icnf-<ano>-<codSGIF|featureId>
  source: string;              // "icnf.areas_ardidas"
  type: "incêndio";
  title: string;
  description: string | null;
  severity: string | null;     // verde|laranja|vermelho por escalão de área
  lat: number | null;          // centroide do polígono (EPSG:4326)
  lng: number | null;
  region: string | null;       // NUTS3 ou distrito (texto livre da fonte)
  district: string | null;     // PI_Distrit normalizado
  municipality: string | null; // PI_Conc normalizado (join key crosswalk)
  occurredAt: string | null;   // ISO — DH_Inicio quando per-fire; senão ano-01-01
  metricValue: number | null;  // AreaHaSIG (área ardida em hectares)
  metricUnit: string | null;   // "ha"
  historic: true;
  url: string | null;
  raw: unknown;                // properties cruas + featureId (max-extraction)
}

const SOURCE = "icnf.areas_ardidas";
const DATASET_URL =
  "https://dados.gov.pt/pt/datasets/areas-ardidas-desde-1975/";

function trimOrNull(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s.length > 0 ? s : null;
}

/** Extrai o ano: campo Ano, ou prefixo do id de feature (ardida_2024.91316), ou da data. */
export function fireYear(props: IcnfFireProperties, featureId?: string): number | null {
  const a = parseNum(props.Ano);
  if (a != null && a >= 1900 && a <= 2100) return Math.trunc(a);
  if (props.DH_Inicio) {
    const m = String(props.DH_Inicio).match(/^(\d{4})/);
    if (m) return Number(m[1]);
  }
  if (featureId) {
    const m = featureId.match(/(\d{4})/);
    if (m) {
      const y = Number(m[1]);
      if (y >= 1900 && y <= 2100) return y;
    }
  }
  return null;
}

/** Área ardida em hectares (AreaHaSIG, fallback AreaHaSGIF). */
export function fireAreaHa(props: IcnfFireProperties): number | null {
  return parseNum(props.AreaHaSIG) ?? parseNum(props.AreaHaSGIF);
}

/** ISO de início do incêndio: DH_Inicio quando per-fire; senão <ano>-01-01 (agregado). */
export function fireOccurredAt(props: IcnfFireProperties, year: number | null): string | null {
  const dh = trimOrNull(props.DH_Inicio);
  if (dh) {
    // Já vem em ISO ("2024-02-04T14:45:00Z"); aceita-o tal e qual.
    if (/^\d{4}-\d{2}-\d{2}/.test(dh)) return dh;
  }
  if (year != null) return `${year}-01-01T00:00:00Z`;
  return null;
}

/**
 * Severidade por escalão de área ardida (proxy de gravidade, sem dado oficial):
 *   >= 1000 ha → vermelho | >= 100 ha → laranja | < 100 ha → verde | sem área → null.
 */
export function fireSeverity(areaHa: number | null): string | null {
  if (areaHa == null) return null;
  if (areaHa >= 1000) return "vermelho";
  if (areaHa >= 100) return "laranja";
  return "verde";
}

/** Geocod (DICOFRE de concelho, 4 díg.) a partir de PI_DICOFRE (6 díg. DICOFRE de freguesia). */
export function fireGeocod(props: IcnfFireProperties): string | null {
  const raw = trimOrNull(props.PI_DICOFRE);
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 4) return null;
  // DICOFRE = DD(distrito)+CC(concelho)+FFF(freguesia). Concelho = 4 primeiros díg.
  return digits.slice(0, 4);
}

/**
 * Centroide simples (média aritmética dos vértices) de uma geometria GeoJSON
 * Polygon/MultiPolygon em EPSG:4326. Devolve [lng, lat] ou null.
 * Não é o centroide de massa, mas chega para situar o incêndio no mapa.
 */
export function geometryCentroid(
  geom: IcnfGeoJsonGeometry | null | undefined,
): { lng: number; lat: number } | null {
  if (!geom || !geom.coordinates) return null;
  let sx = 0;
  let sy = 0;
  let n = 0;
  const walk = (node: unknown): void => {
    if (!Array.isArray(node)) return;
    // Par [x, y] numérico → vértice.
    if (
      node.length >= 2 &&
      typeof node[0] === "number" &&
      typeof node[1] === "number"
    ) {
      sx += node[0];
      sy += node[1];
      n++;
      return;
    }
    for (const child of node) walk(child);
  };
  walk(geom.coordinates);
  if (n === 0) return null;
  return { lng: sx / n, lat: sy / n };
}

function fireId(props: IcnfFireProperties, featureId: string | undefined, year: number | null): string | null {
  // Per-fire: código único da ocorrência (estável entre edições/camadas).
  const code = trimOrNull(props.Cod_SGIF) ?? trimOrNull(props.Cod_ANEPC);
  if (code) return `icnf-${code}`;
  // Agregado sem código: usa o featureId INTEGRAL (inclui a camada, p.ex.
  // "ardida_1990_1999.12655") — único por camada, evita colisões entre anos.
  if (featureId) return `icnf-${featureId}`;
  if (year != null) return `icnf-${year}-${Math.random().toString(36).slice(2, 8)}`;
  return null;
}

function buildTitle(props: IcnfFireProperties, year: number | null, areaHa: number | null): string {
  const place = trimOrNull(props.PI_Conc) ?? trimOrNull(props.PI_Distrit) ?? trimOrNull(props.PI_NUTS3);
  const ha = areaHa != null ? `${areaHa.toFixed(1)} ha` : "área desconhecida";
  const when = year != null ? String(year) : "?";
  return place ? `Incêndio ${when} — ${place} (${ha})` : `Incêndio ${when} (${ha})`;
}

function buildDescription(props: IcnfFireProperties): string | null {
  const parts: string[] = [];
  const causa = trimOrNull(props.Causa_Desc) ?? trimOrNull(props.Causa_Tipo);
  if (causa) parts.push(`Causa: ${causa}`);
  const freg = trimOrNull(props.PI_Freg);
  const local = trimOrNull(props.PI_Local);
  if (freg || local) parts.push([freg, local].filter(Boolean).join(", "));
  const pov = parseNum(props.AreaHaPov);
  const mato = parseNum(props.AreaHaMato);
  const agri = parseNum(props.AreaHaAgri);
  const breakdown: string[] = [];
  if (pov != null && pov > 0) breakdown.push(`${pov.toFixed(1)} ha povoamento`);
  if (mato != null && mato > 0) breakdown.push(`${mato.toFixed(1)} ha mato`);
  if (agri != null && agri > 0) breakdown.push(`${agri.toFixed(1)} ha agrícola`);
  if (breakdown.length) parts.push(breakdown.join(" · "));
  return parts.length ? parts.join(" — ") : null;
}

/**
 * Mapeia UMA feature de área ardida → EventBurnRecord, ou null se não houver id
 * nem ano (registo inutilizável). Tolera o esquema mínimo (só Ano + AreaHaSIG).
 */
export function mapBurnFeature(feat: IcnfFeature | null | undefined): EventBurnRecord | null {
  if (!feat || typeof feat !== "object") return null;
  const props = (feat.properties ?? {}) as IcnfFireProperties;
  const featureId = trimOrNull(feat.id) ?? undefined;
  const year = fireYear(props, featureId);
  const id = fireId(props, featureId, year);
  if (!id) return null;
  if (year == null && fireAreaHa(props) == null) return null;

  const areaHa = fireAreaHa(props);
  const centroid = geometryCentroid(feat.geometry);
  const district = trimOrNull(props.PI_Distrit);
  const municipality = trimOrNull(props.PI_Conc);
  const region = trimOrNull(props.PI_NUTS3) ?? district;

  return {
    id,
    source: SOURCE,
    type: "incêndio",
    title: buildTitle(props, year, areaHa),
    description: buildDescription(props),
    severity: fireSeverity(areaHa),
    lat: centroid ? centroid.lat : null,
    lng: centroid ? centroid.lng : null,
    region,
    district,
    municipality,
    occurredAt: fireOccurredAt(props, year),
    metricValue: areaHa,
    metricUnit: areaHa != null ? "ha" : null,
    historic: true,
    url: DATASET_URL,
    raw: { ...props, _featureId: featureId ?? null, _geocod: fireGeocod(props) },
  };
}

/**
 * Mapeia uma FeatureCollection WFS → EventBurnRecord[]. Descarta features sem
 * id/ano aproveitável. Dedup por id (a última vence) para tolerar sobreposições
 * entre camadas.
 */
export function mapIcnf(
  fc: IcnfFeatureCollection | null | undefined,
): EventBurnRecord[] {
  const feats = fc?.features;
  if (!Array.isArray(feats)) return [];
  const seen = new Map<string, EventBurnRecord>();
  for (const f of feats) {
    const rec = mapBurnFeature(f);
    if (rec) seen.set(rec.id, rec);
  }
  return [...seen.values()];
}
