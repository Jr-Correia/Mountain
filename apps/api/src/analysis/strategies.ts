import type { SignalType } from "./signals";

export interface Strategy {
  type: SignalType;
  label: string;
  hypothesis: string; // que esquema de corrupção/risco procura
  rule: string; // regra computável, em linguagem simples
  strength: "alto" | "medio" | "exploratorio";
}

/** Catálogo das estratégias de deteção ativas. Gera PISTAS, não veredictos. */
export const STRATEGIES: Strategy[] = [
  {
    type: "fracionamento",
    label: "Fracionamento de contratos",
    hypothesis: "Dividir uma compra grande em vários ajustes diretos para fugir ao concurso público.",
    rule: "Mesmo par entidade↔empresa, ≥3 ajustes diretos, todos < 75 000 €, soma ≥ 75 000 €, em ≤ 180 dias.",
    strength: "alto",
  },
  {
    type: "concentracao",
    label: "Concentração de fornecedor",
    hypothesis: "Uma entidade canaliza a maioria do gasto para um único fornecedor (captura).",
    rule: "Um fornecedor concentra ≥ 60% do valor adjudicado por uma entidade (≥ 100 000 €, ≥ 2 contratos).",
    strength: "medio",
  },
  {
    type: "predominancia_ajuste",
    label: "Predominância de ajuste direto",
    hypothesis: "Entidade que quase nunca abre concurso — pouca concorrência, mais risco.",
    rule: "≥ 70% dos contratos da entidade são ajuste direto (mín. 4 contratos).",
    strength: "medio",
  },
  {
    type: "perto_limite",
    label: "Valor junto ao limite legal",
    hypothesis: "Preço 'ajustado' para ficar mesmo abaixo do limiar que obrigaria a outro procedimento.",
    rule: "Ajuste direto com valor nas bandas imediatamente abaixo de 20 000 / 30 000 / 75 000 €.",
    strength: "exploratorio",
  },
  {
    type: "derrapagem",
    label: "Derrapagem de custos",
    hypothesis: "Proposta baixa para ganhar, seguida de aumentos — preço final muito acima do contratado.",
    rule: "Preço total efetivo > 115% do preço contratual (base > 1 000 €).",
    strength: "alto",
  },
  {
    type: "fim_de_ano",
    label: "Concentração em dezembro",
    hypothesis: "Execução apressada de orçamento / urgência fabricada no fecho do ano.",
    rule: "≥ 40% dos contratos da entidade (mín. 6) são celebrados/publicados em dezembro.",
    strength: "exploratorio",
  },
  {
    type: "captura_fornecedor",
    label: "Captura de fornecedor",
    hypothesis: "Empresa que vive quase só de um comprador público — dependência/captura.",
    rule: "Fornecedor com ≥ 80% da sua faturação pública vinda de uma só entidade (≥ 100 000 €, ≥ 5 contratos).",
    strength: "alto",
  },
  {
    type: "anomalia_temporal",
    label: "Contrato celebrado antes de adjudicado",
    hypothesis: "Decisão pré-determinada ou registo a posteriori — a cronologia é impossível.",
    rule: "Data de celebração anterior à data de decisão de adjudicação (Portal BASE).",
    strength: "alto",
  },
  {
    type: "aditamentos",
    label: "Aditamentos sucessivos",
    hypothesis: "Proposta baixa para ganhar, depois aditamentos que inflacionam o preço (scope creep).",
    rule: "Contrato com ≥ 2 modificações contratuais, ou preço alterado > 150% do valor inicial.",
    strength: "alto",
  },
  {
    type: "janela_curta",
    label: "Janela de submissão curta",
    hypothesis: "Pouco tempo para concorrer = concorrência afastada / vencedor pré-determinado (Fazekas).",
    rule: "Concurso público com prazo de propostas ≤ 3 dias (ou negativo, anterior à publicação).",
    strength: "alto",
  },
  // ── detetores extra (signals-extra.ts) ──────────────────────────────────
  {
    type: "concentracao",
    label: "Concorrente único em concursos formais",
    hypothesis: "Mesmo fornecedor sempre escolhido em procedimentos não-ajuste — possível concorrência de fachada.",
    rule: "Par entidade↔fornecedor com ≥ 3 contratos formais (não-ajuste), total ≥ 100 000 €, fornecedor sempre vencedor.",
    strength: "alto",
  },
  {
    type: "anomalia_temporal",
    label: "Prazo curto entre publicação e celebração",
    hypothesis: "Contrato celebrado dias após publicação — decisão possivelmente pré-determinada antes do concurso.",
    rule: "Intervalo publicação→celebração ≤ 3 dias em contratos ≥ 50 000 €.",
    strength: "alto",
  },
  {
    type: "predominancia_ajuste",
    label: "Fornecedor omnipresente em ajustes diretos",
    hypothesis: "Empresa que acumula ajustes de muitas entidades distintas — padrão de fornecedor de eleição.",
    rule: "Fornecedor com ajustes diretos de ≥ 3 entidades adjudicantes distintas, total ≥ 200 000 €.",
    strength: "medio",
  },
  {
    type: "perto_limite",
    label: "Valor redondo em ajuste direto",
    hypothesis: "Valor claramente negociado (múltiplo de 10 000 €) sem referência de mercado.",
    rule: "Ajuste direto com valor_eur divisível por 10 000 e ≥ 50 000 €.",
    strength: "exploratorio",
  },
  {
    type: "concentracao",
    label: "CPV ausente em contratos de alto valor",
    hypothesis: "Omisão habitual de CPV dificulta rastreabilidade e cruzamento de dados.",
    rule: "Entidade com ≥ 50% dos contratos ≥ 50k € sem CPV válido (mín. 3 contratos de alto valor).",
    strength: "medio",
  },
  {
    type: "concentracao",
    label: "Monopólio de fornecedor numa zona",
    hypothesis: "Captura territorial do mercado público local por um único fornecedor.",
    rule: "Fornecedor concentra ≥ 60% do valor adjudicado numa zona geográfica (≥ 100 000 €, ≥ 2 contratos).",
    strength: "medio",
  },
  {
    type: "perto_limite",
    label: "Padrão sistemático perto do limite por entidade",
    hypothesis: "Entidade que emite repetidamente ajustes nas bandas mesmo-abaixo dos limiares legais.",
    rule: "≥ 3 ajustes diretos nas bandas [19k,20k), [28,5k,30k) ou [71,25k,75k) € pela mesma entidade.",
    strength: "alto",
  },
];
