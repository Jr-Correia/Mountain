// Tipos da ontologia Mountain Foundry (SP1).
// A ontologia é DECLARATIVA: tipos de objeto mapeiam tabelas existentes (sem ETL),
// links mapeiam junções 1:N por chave. Identificadores (tabelas/colunas/operadores)
// vêm SEMPRE daqui — nunca do request (anti-injeção por allowlist).

export type FilterOp = "eq" | "in" | "gte" | "lte" | "like";

export interface PropDef {
  /** Nome exposto na API (camelCase). */
  name: string;
  /** Coluna real na tabela. */
  col: string;
  type: "text" | "number" | "date" | "json";
  label: string;
  unit?: string;
  /** Operadores de filtro permitidos (like só com trgm/FTS por trás). */
  filter?: FilterOp[];
  /** Pode ser usado em ORDER BY. */
  sortable?: boolean;
}

/** Cláusula de pesquisa: `where` usa '?' como placeholder (renumerado pelo builder). */
export interface SearchClause {
  where: string;
  params: unknown[];
}

export interface ObjectTypeDef {
  /** Slug permanente (deep-links dependem dele). */
  id: string;
  label: string;
  labelPlural: string;
  icon?: string;
  table: string;
  pk: string;
  /** Prop usada como título humano. */
  titleProp: string;
  subtitleProp?: string;
  /** Propriedades EXPLÍCITAS — nunca SELECT *. */
  props: PropDef[];
  /** Pesquisa por termo (declarada em código; termo entra como param). */
  search?: (term: string) => SearchClause;
  defaultSort: { prop: string; dir: "asc" | "desc" };
  /** Índices exigidos (verificados em pg_indexes no boot). */
  requiredIndexes?: string[];
  /** WHERE estático (sem params) — fatia de tabela partilhada (ex.: corporate em sanctions_pep). */
  tableWhere?: string;
  /** Grão explícito no rótulo (ex.: mandato em elected_officials). */
  grainLabel?: string;
  /** Nota honesta de cobertura/denominador (mostrada na UI). */
  coverage?: string;
  /** Observações não pagináveis pelo endpoint genérico (ex.: indicator_values). */
  observations?: "aggregate-only";
}

export type CountStrategy =
  /** Coluna pré-computada no lado one (ex.: entities.as_authority_count). */
  | { kind: "precomputed"; col: string }
  /** SQL sobre matview com $1 = chave do lado one (ex.: SUM em mv_series_contracts_muni). */
  | { kind: "mv"; sql: string }
  /** Sem contagem (a UI não mostra número — nunca count(*) live). */
  | { kind: "none" };

export type LinkState = "ativo" | "experimental" | "bloqueado";

export interface LinkTypeDef {
  id: string;
  kind: "exato" | "derivado" | "provavel";
  /** Lado "um" da relação 1:N. */
  oneType: string;
  /** Prop do lado one cujo VALOR é a chave de junção (ex.: entidade.nif). */
  oneKeyProp: string;
  /** Lado "muitos". */
  manyType: string;
  /** Coluna FK no lado many (ex.: contracts.contracting_authority_nif). */
  manyCol: string;
  /** Rótulos por direção: a partir do one ("Contratos adjudicados") e do many ("Adjudicante"). */
  labelFromOne: string;
  labelFromMany: string;
  count: CountStrategy;
  /** Buckets anuais opcionais ($1 = chave do one) → [{year, n}]. */
  buckets?: { sql: string };
  /** Nota honesta de cobertura, com denominador (mostrada na UI). */
  coverage?: string;
  /** WHERE extra no lado many (ex.: "geocod <> ''" para excluir a sentinela). */
  manyExtraWhere?: string;
  /** Estado declarado; o boot recalcula por volumetria (0 linhas → experimental). */
  state?: LinkState;
  /**
   * Count MV quando o objeto pedido está no lado many (ex.: eleito→município).
   * $1 = chave obtida do objeto many (prop manyCol ou id).
   */
  reverseCount?: { kind: "mv"; sql: string };
}

/** Filtro pedido pelo cliente (validado contra a allowlist do tipo). */
export interface Filter {
  prop: string;
  op: FilterOp;
  value: string;
}
