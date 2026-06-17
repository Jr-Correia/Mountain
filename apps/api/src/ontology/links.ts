// LinkTypes SP1 (exato: NIF, geocod) + SP2 (derivado/provável via MV/crosswalk/region_code_dim).
// Counts NUNCA live: pré-computados, matview ou EXISTS indexado — nunca count(*) ad-hoc.
// Coverage declarada com denominador — a UI mostra-a.
import type { LinkTypeDef } from "./types";

const SANCAO_CORPORATE = "schema IN ('Company', 'Organization', 'LegalEntity')";

/** Códigos INE/DICOFRE de um concelho via region_code_dim (não igualdade direta geocod). */
const MUNI_REGION_CODES_SQL = `
  SELECT r.region_code FROM region_code_dim r
  WHERE r.region_norm = (SELECT lower(municipio) FROM muni_crosswalk WHERE geocod = $1)
  UNION ALL SELECT $1::text`;

export const LINKS: LinkTypeDef[] = [
  {
    id: "adjudicou",
    kind: "exato",
    oneType: "entidade",
    oneKeyProp: "nif",
    manyType: "contrato",
    manyCol: "contracting_authority_nif",
    labelFromOne: "Contratos adjudicados (como adjudicante)",
    labelFromMany: "Adjudicante",
    count: { kind: "precomputed", col: "as_authority_count" },
    coverage: "junção por NIF — entidades sem NIF devolvem 0 (não é ausência de contratos)",
  },
  {
    id: "forneceu",
    kind: "exato",
    oneType: "entidade",
    oneKeyProp: "nif",
    manyType: "contrato",
    manyCol: "contractor_nif",
    labelFromOne: "Contratos fornecidos (como adjudicatário)",
    labelFromMany: "Adjudicatário",
    count: { kind: "precomputed", col: "as_contractor_count" },
    coverage: "junção por NIF — entidades sem NIF devolvem 0 (não é ausência de contratos)",
  },
  {
    id: "localizado-em",
    kind: "exato",
    oneType: "municipio",
    oneKeyProp: "geocod",
    manyType: "contrato",
    manyCol: "geocod",
    labelFromOne: "Contratos executados no município",
    labelFromMany: "Município de execução",
    count: {
      kind: "mv",
      sql: "SELECT COALESCE(SUM(n_contracts), 0)::int AS n FROM mv_series_contracts_muni WHERE geocod = $1",
    },
    buckets: {
      sql: "SELECT period_year AS year, n_contracts::int AS n FROM mv_series_contracts_muni WHERE geocod = $1 ORDER BY 1",
    },
    coverage: "88% dos contratos têm geocod; sentinela '' = irrecuperável (excluída)",
    manyExtraWhere: "geocod <> ''",
  },
  // ── SP2 (Track G2) ────────────────────────────────────────────────────────
  {
    id: "sancao-provavel",
    kind: "provavel",
    oneType: "entidade",
    oneKeyProp: "id",
    manyType: "sancao-empresa",
    manyCol: "id",
    labelFromOne: "Sanções prováveis (name-match + juiz-IA)",
    labelFromMany: "Entidades nacionais prováveis",
    count: {
      kind: "mv",
      sql: "SELECT count(*)::int AS n FROM mv_lead_sanction WHERE entity_id = $1",
    },
    coverage:
      "mv_lead_sanction (trgm ≥0,82) + lead_verdicts (juiz-IA); ~6 leads hoje — homónimos possíveis até veredicto",
    state: "experimental",
  },
  {
    id: "mandato-em",
    kind: "derivado",
    oneType: "municipio",
    oneKeyProp: "geocod",
    manyType: "eleito",
    manyCol: "municipality",
    labelFromOne: "Eleitos com mandato neste concelho",
    labelFromMany: "Município do mandato (crosswalk)",
    count: {
      kind: "mv",
      sql: `SELECT count(*)::int AS n FROM elected_officials e
            WHERE lower(e.municipality) = lower((SELECT municipio FROM muni_crosswalk WHERE geocod = $1))`,
    },
    reverseCount: {
      kind: "mv",
      sql: "SELECT count(*)::int AS n FROM muni_crosswalk m WHERE lower(m.municipio) = lower($1)",
    },
    coverage: "junção lower(nome)=lower(crosswalk) — 305/306 distintos casam; não é geocod",
  },
  {
    id: "ocorreu-em",
    kind: "derivado",
    oneType: "municipio",
    oneKeyProp: "geocod",
    manyType: "evento",
    manyCol: "municipality",
    labelFromOne: "Eventos neste concelho",
    labelFromMany: "Município do evento (crosswalk)",
    count: {
      kind: "mv",
      sql: `SELECT count(*)::int AS n FROM events ev
            WHERE lower(ev.municipality) = lower((SELECT municipio FROM muni_crosswalk WHERE geocod = $1))`,
    },
    reverseCount: {
      kind: "mv",
      sql: "SELECT count(*)::int AS n FROM muni_crosswalk m WHERE lower(m.municipio) = lower($1)",
    },
    coverage: "municipality em ~27% dos eventos; junção lower(nome)=crosswalk; backfill geocod agendado",
  },
  {
    id: "tem-indicador",
    kind: "derivado",
    oneType: "municipio",
    oneKeyProp: "geocod",
    manyType: "indicador",
    manyCol: "id",
    labelFromOne: "Indicadores com observações neste concelho",
    labelFromMany: "Municípios com dados deste indicador",
    count: {
      kind: "mv",
      sql: `SELECT count(DISTINCT iv.indicator_id)::int AS n FROM indicator_values iv
            WHERE iv.region_code IN (${MUNI_REGION_CODES_SQL})`,
    },
    reverseCount: {
      kind: "mv",
      sql: `SELECT count(DISTINCT m.geocod)::int AS n FROM muni_crosswalk m
            WHERE EXISTS (
              SELECT 1 FROM indicator_values iv
              WHERE iv.indicator_id = $1
                AND iv.region_code IN (
                  SELECT r.region_code FROM region_code_dim r
                  WHERE r.region_norm = lower(m.municipio)
                  UNION ALL SELECT m.geocod
                )
              LIMIT 1
            )`,
    },
    coverage:
      "via region_code_dim (NÃO geocod=region_code directo — ~0,9%); inclui códigos INE alargados por nome normalizado",
  },
];
