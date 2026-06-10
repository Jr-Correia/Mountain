// Catálogo de dados — taxonomia navegável: temas → subtemas → indicadores → dimensões
// (do ine_catalog + indicator_values) e o inventário de tabelas da plataforma (campos + contagens).
// Alimenta a /catalogo no site: "que dados temos".

import { sql } from "../db/client";

// ── INE/PORDATA: temas → subtemas → indicadores → dimensões ──────────────────

export interface CatalogTheme {
  theme: string;
  subthemes: number;
  indicators: number;
  ingested: number;
}

/** Temas do catálogo INE (13k indicadores) com nº de subtemas/indicadores/ingeridos. */
export async function catalogThemes(): Promise<CatalogTheme[]> {
  const rows = await sql`
    SELECT coalesce(nullif(btrim(theme), ''), '(sem tema)') AS theme,
           count(DISTINCT coalesce(nullif(btrim(subtheme), ''), '—'))::int AS subthemes,
           count(*)::int AS indicators,
           count(*) FILTER (WHERE values_ingested_at IS NOT NULL)::int AS ingested
    FROM ine_catalog
    GROUP BY 1
    ORDER BY indicators DESC`;
  return rows as unknown as CatalogTheme[];
}

export interface CatalogIndicator {
  varcd: string;
  title: string;
  subtheme: string;
  geoLevel: string | null;
  periodicity: string | null;
  lastPeriod: string | null;
  valueCount: number | null;
  ingested: boolean;
}

export interface CatalogThemeOpts { q?: string; limit?: number; offset?: number; }

/** Indicadores de um tema (paginado — agrupados no cliente por subtema). */
export async function catalogTheme(theme: string, opts: CatalogThemeOpts = {}): Promise<CatalogIndicator[]> {
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const offset = Math.max(opts.offset ?? 0, 0);
  const q = opts.q?.trim();
  const rows = await sql`
    SELECT varcd, title,
           coalesce(nullif(btrim(subtheme), ''), '—') AS subtheme,
           geo_level AS "geoLevel", periodicity, last_period AS "lastPeriod",
           value_count AS "valueCount", (values_ingested_at IS NOT NULL) AS ingested
    FROM ine_catalog
    WHERE coalesce(nullif(btrim(theme), ''), '(sem tema)') = ${theme}
      ${q ? sql`AND title ILIKE ${"%" + q + "%"}` : sql``}
    ORDER BY subtheme NULLS LAST, title
    LIMIT ${limit} OFFSET ${offset}`;
  return rows as unknown as CatalogIndicator[];
}

export interface IndicatorDims {
  varcd: string;
  ingested: boolean;
  regions: number;
  periodRange: { from: string | null; to: string | null };
  dimensions: string[]; // nomes das dimensões (chaves *_t do dims jsonb), ex. "dim_3_t"
  categories: string[]; // valores observados (ex. "Homens", "Mulheres", "65 e mais anos")
}

/** Dimensões/categorias reais de um indicador (o "por sexo e idade → homens/mulheres/…"). */
export async function indicatorDims(varcd: string): Promise<IndicatorDims> {
  const id = `ine:${varcd}`;
  const [meta] = await sql`
    SELECT (values_ingested_at IS NOT NULL) AS ingested FROM ine_catalog WHERE varcd = ${varcd}`;
  const cats = await sql`
    SELECT DISTINCT category FROM indicator_values
    WHERE indicator_id = ${id} AND btrim(category) <> '' ORDER BY category LIMIT 400`;
  const dimKeys = await sql`
    SELECT DISTINCT jsonb_object_keys(dims) AS k FROM indicator_values
    WHERE indicator_id = ${id} AND dims IS NOT NULL LIMIT 60`;
  const [agg] = await sql`
    SELECT count(DISTINCT region_code)::int AS regions,
           min(period) AS "from", max(period) AS "to"
    FROM indicator_values WHERE indicator_id = ${id}`;
  return {
    varcd,
    ingested: !!meta?.ingested,
    regions: (agg?.regions as number) ?? 0,
    periodRange: { from: (agg?.from as string) ?? null, to: (agg?.to as string) ?? null },
    dimensions: (dimKeys as { k: string }[]).map((r) => r.k).filter((k) => k.endsWith("_t")),
    categories: (cats as { category: string }[]).map((r) => r.category),
  };
}

// ── Inventário de tabelas da plataforma (campos + contagens) ─────────────────

interface DatasetDef {
  table: string;
  label: string;
  group: string;
  desc: string;
  joinKeys: string;
}

// Curadoria das tabelas principais (descrição + chaves de ligação). Colunas e
// contagens vêm da BD em runtime.
const DATASETS: DatasetDef[] = [
  { table: "contracts", label: "Contratos públicos", group: "Contratação", desc: "Contratos do Portal BASE/IMPIC: adjudicante, adjudicatário, procedimento, valor, CPV, local.", joinKeys: "NIF · Município · CPV · Data" },
  { table: "contract_amendments", label: "Modificações contratuais", group: "Contratação", desc: "Aditamentos a contratos (preço alterado, fundamento, datas).", joinKeys: "contract_id" },
  { table: "announcements", label: "Anúncios de procedimento", group: "Contratação", desc: "Anúncios BASE com prazo de propostas (sinal de 'janela curta').", joinKeys: "Nº anúncio · NIF" },
  { table: "entities", label: "Entidades", group: "Contratação", desc: "Adjudicantes + adjudicatários agregados (contagens e valores por NIF).", joinKeys: "NIF · Nome" },
  { table: "eu_grants", label: "Subsídios EU (PRR + PAC)", group: "Fundos", desc: "Beneficiários de fundos europeus: PRR e pagamentos FEAGA/FEADER (IFAP).", joinKeys: "NIF · Município" },
  { table: "indicators", label: "Indicadores (séries)", group: "Estatística", desc: "Backbone de séries temporais (INE, Eurostat, BPstat, SNS, SIEJ…).", joinKeys: "geocod · Período" },
  { table: "indicator_values", label: "Observações estatísticas", group: "Estatística", desc: "Valores por região/período/categoria — o detalhe das séries (35M).", joinKeys: "geocod · Período · dims" },
  { table: "ine_catalog", label: "Catálogo INE", group: "Estatística", desc: "Catálogo completo do INE (tema/subtema/indicador) — o que existe para ingerir.", joinKeys: "varcd · tema" },
  { table: "muni_crosswalk", label: "Crosswalk municípios", group: "Geografia", desc: "Município ↔ geocod INE ↔ distrito ↔ NUTS — liga indicadores a contratos/eventos.", joinKeys: "geocod · Município · Distrito" },
  { table: "infrastructure_poi", label: "Infraestrutura (OSM)", group: "Geografia", desc: "Pontos físicos: hospitais, polícia, bombeiros, escolas, abrigos.", joinKeys: "Município · Nome · lat/lng" },
  { table: "media_ownership", label: "Propriedade de media", group: "Poder & Media", desc: "Donos, participações e órgãos sociais dos meios de comunicação (ERC).", joinKeys: "NIF · Pessoa" },
  { table: "regulated_entities", label: "Entidades reguladas (CMVM)", group: "Poder & Media", desc: "Intermediários, participações qualificadas e lista de não-autorizados.", joinKeys: "NIF · Nome" },
  { table: "elected_officials", label: "Eleitos locais", group: "Poder & Media", desc: "Autarcas/eleitos por município e mandato (conflito de interesses).", joinKeys: "Pessoa · Município · Período" },
  { table: "parliamentary_attendance", label: "Presenças parlamentares", group: "Poder & Media", desc: "Presenças/faltas dos deputados em plenário.", joinKeys: "Pessoa · Partido · Data" },
  { table: "company_officers", label: "Administradores/gerentes", group: "Poder & Media", desc: "Quem gere as empresas (atos societários) — substituto legal do RCBE.", joinKeys: "NIF · Pessoa" },
  { table: "entity_cae", label: "CAE por NIF", group: "Contratação", desc: "Setor de atividade (CAE principal/secundários) das entidades.", joinKeys: "NIF" },
  { table: "certified_entities", label: "Entidades certificadas (DGERT)", group: "Contratação", desc: "Entidades formadoras certificadas (cruzam com fundos FSE/PRR).", joinKeys: "NIF · Nome" },
  { table: "tourism_establishments", label: "Turismo (AL, casinos, bingos)", group: "Licenciados", desc: "Alojamento Local, empreendimentos, agências, casinos e bingos licenciados.", joinKeys: "NIF · Município" },
  { table: "audit_reports", label: "Auditorias (Tribunal de Contas)", group: "Justiça", desc: "Relatórios e pareceres do Tribunal de Contas.", joinKeys: "Entidade · Data" },
  { table: "legal_acts", label: "Atos do DRE", group: "Justiça", desc: "Diário da República — nomeações, despachos, concursos (texto integral).", joinKeys: "ELI · Emissor · Data" },
  { table: "jurisprudence", label: "Jurisprudência", group: "Justiça", desc: "Acórdãos dos tribunais superiores (corrupção/peculato/…).", joinKeys: "Tribunal · Data" },
  { table: "web_archive_snapshots", label: "Arquivo web (Arquivo.pt)", group: "Outros", desc: "Páginas arquivadas — recupera conteúdo apagado/alterado.", joinKeys: "Domínio · Data" },
  { table: "news_articles", label: "Notícias", group: "Outros", desc: "Artigos com autores/tags/texto integral (cruzam menções a entidades/pessoas).", joinKeys: "Menção · Data" },
  { table: "events", label: "Eventos / catástrofes", group: "Outros", desc: "Sismos, incêndios, avisos (tempo real + histórico).", joinKeys: "Município · Distrito · Data" },
  { table: "cases", label: "Casos", group: "Outros", desc: "Catálogo curado de casos (corrupção/política) com ligações.", joinKeys: "Entidades · Pessoas · Partidos" },
];

export interface DatasetColumn { name: string; type: string }
export interface DatasetInfo extends DatasetDef {
  rows: number;
  columns: DatasetColumn[];
}

/** Inventário das tabelas: descrição curada + colunas reais (information_schema) + contagem. */
export async function datasetCatalog(): Promise<{ groups: string[]; datasets: DatasetInfo[] }> {
  const names = DATASETS.map((d) => d.table);
  const cols = (await sql`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = ANY(${names})
    ORDER BY ordinal_position`) as { table_name: string; column_name: string; data_type: string }[];
  const colsBy = new Map<string, DatasetColumn[]>();
  for (const c of cols) {
    const arr = colsBy.get(c.table_name) ?? [];
    arr.push({ name: c.column_name, type: simpleType(c.data_type) });
    colsBy.set(c.table_name, arr);
  }

  const out: DatasetInfo[] = [];
  for (const d of DATASETS) {
    let rows = 0;
    try {
      const [r] = await sql.unsafe(`SELECT count(*)::bigint c FROM ${d.table}`);
      rows = Number((r as { c: string }).c);
    } catch {
      rows = -1; // tabela ainda não existe
    }
    out.push({ ...d, rows, columns: colsBy.get(d.table) ?? [] });
  }
  const groups = [...new Set(DATASETS.map((d) => d.group))];
  return { groups, datasets: out };
}

function simpleType(t: string): string {
  if (t.includes("timestamp")) return "data/hora";
  if (t === "date") return "data";
  if (t === "jsonb" || t === "json") return "json";
  if (t.includes("char") || t === "text") return "texto";
  if (t.includes("int") || t === "numeric" || t.includes("double")) return "número";
  if (t === "boolean") return "sim/não";
  if (t === "ARRAY") return "lista";
  return t;
}
