/**
 * Seed — Pilar P6: Catálogo de Casos.
 *
 * Idempotente: ON CONFLICT (id) DO UPDATE.
 * Correr: bun run apps/api/scripts/seed-cases.ts
 *
 * NOTA ÉTICA: Os dados abaixo descrevem factos processuais públicos e mediáticos.
 * A linguagem é deliberadamente cautelosa ("alegado", "investigação", "arguido").
 * A plataforma regista o ESTADO PROCESSUAL, não emite veredictos.
 * Presunção de inocência vigora enquanto não houver condenação transitada em julgado.
 */

import { sql } from "../src/db/client";

interface SeedCase {
  id: string;
  name: string;
  summary: string;
  start_date: string;
  end_date: string | null;
  status: string;
  tags: string[];
  entities: string[];
  politicians: string[];
  parties: string[];
  amount_eur: number | null;
  sources: { title: string; url: string }[];
}

const CASES: SeedCase[] = [
  {
    id: "operacao-marques",
    name: "Operação Marquês",
    summary:
      "Investigação a alegada corrupção passiva, branqueamento de capitais e fraude fiscal. " +
      "Ex-Primeiro-Ministro José Sócrates foi constituído arguido. Após fase de instrução, " +
      "o processo prosseguiu parcialmente para julgamento. " +
      "Presunção de inocência assegurada até decisão final transitada em julgado.",
    start_date: "2014-11-21",
    end_date: null,
    status: "julgamento",
    tags: ["corrupção", "branqueamento", "fraude fiscal"],
    entities: [],
    politicians: ["José Sócrates"],
    parties: ["PS"],
    amount_eur: null,
    sources: [
      {
        title: "Wikipédia — Operação Marquês",
        url: "https://pt.wikipedia.org/wiki/Opera%C3%A7%C3%A3o_Marqu%C3%AAs",
      },
    ],
  },
  {
    id: "caso-bes-ges",
    name: "Colapso do BES / Grupo Espírito Santo",
    summary:
      "Colapso do Banco Espírito Santo em julho de 2014 e resolução pelo Banco de Portugal. " +
      "Ex-presidente Ricardo Salgado constituído arguido em vários processos por alegada burla, " +
      "abuso de confiança e outros crimes financeiros. Processos em fase de julgamento.",
    start_date: "2014-07-01",
    end_date: null,
    status: "julgamento",
    tags: ["banca", "burla", "fraude financeira"],
    entities: ["BES", "GES", "Novo Banco"],
    politicians: ["Ricardo Salgado"],
    parties: [],
    amount_eur: null,
    sources: [
      {
        title: "Wikipédia — Banco Espírito Santo",
        url: "https://pt.wikipedia.org/wiki/Banco_Esp%C3%ADrito_Santo",
      },
    ],
  },
  {
    id: "caso-bpn",
    name: "BPN",
    summary:
      "Banco Português de Negócios nacionalizado em novembro de 2008. " +
      "Investigação e subsequentes condenações por gestão danosa, fraude e outros crimes financeiros. " +
      "Ex-presidente Oliveira e Costa condenado.",
    start_date: "2008-11-01",
    end_date: null,
    status: "condenação",
    tags: ["banca", "fraude", "gestão danosa"],
    entities: ["BPN"],
    politicians: ["Oliveira e Costa"],
    parties: [],
    amount_eur: null,
    sources: [
      {
        title: "Wikipédia — BPN",
        url: "https://pt.wikipedia.org/wiki/Banco_Portugu%C3%AAs_de_Neg%C3%B3cios",
      },
    ],
  },
  {
    id: "operacao-influencer",
    name: "Operação Influencer",
    summary:
      "Investigação pelo DCIAP a alegadas irregularidades em negócios de lítio, hidrogénio verde " +
      "e data centers. As buscas em novembro de 2023 levaram à demissão do Primeiro-Ministro " +
      "António Costa. Subsequentemente o MP comunicou não existirem indícios bastantes quanto ao " +
      "ex-PM. Cautela máxima quanto a qualquer afirmação de culpabilidade.",
    start_date: "2023-11-07",
    end_date: null,
    status: "investigação",
    tags: ["lítio", "hidrogénio", "data center", "corrupção"],
    entities: [],
    politicians: ["António Costa"],
    parties: ["PS"],
    amount_eur: null,
    sources: [
      {
        title: "Wikipédia — Operação Influencer",
        url: "https://pt.wikipedia.org/wiki/Opera%C3%A7%C3%A3o_Influencer",
      },
    ],
  },
  {
    id: "caso-face-oculta",
    name: "Face Oculta",
    summary:
      "Investigação a alegada rede de tráfico de influência e corrupção em torno de negócios " +
      "de sucata e resíduos industriais. Resultou em condenações, incluindo de Armando Vara " +
      "por tráfico de influência.",
    start_date: "2009-10-01",
    end_date: null,
    status: "condenação",
    tags: ["tráfico de influência", "corrupção"],
    entities: [],
    politicians: ["Armando Vara"],
    parties: [],
    amount_eur: null,
    sources: [
      {
        title: "Wikipédia — Face Oculta",
        url: "https://pt.wikipedia.org/wiki/Face_Oculta",
      },
    ],
  },
  {
    id: "caso-freeport",
    name: "Freeport",
    summary:
      "Alegado favorecimento ilícito no processo de licenciamento do outlet Freeport em Alcochete. " +
      "O então visado José Sócrates viu o processo arquivado pelo MP sem acusação. " +
      "Regista-se o estado processual final: arquivado quanto ao principal visado.",
    start_date: "2002-01-01",
    end_date: "2010-01-01",
    status: "arquivado",
    tags: ["favorecimento", "licenciamento"],
    entities: ["Freeport"],
    politicians: ["José Sócrates"],
    parties: [],
    amount_eur: null,
    sources: [
      {
        title: "Wikipédia — Caso Freeport",
        url: "https://pt.wikipedia.org/wiki/Caso_Freeport",
      },
    ],
  },
  {
    id: "caso-submarinos",
    name: "Submarinos",
    summary:
      "Alegadas contrapartidas e comissões indevidas na aquisição de dois submarinos para a " +
      "Marinha Portuguesa durante o governo PSD/CDS-PP. Processo arquivado após investigação.",
    start_date: "2004-01-01",
    end_date: null,
    status: "arquivado",
    tags: ["defesa", "comissões", "contrapartidas"],
    entities: [],
    politicians: [],
    parties: ["PSD", "CDS-PP"],
    amount_eur: null,
    sources: [
      {
        title: "Wikipédia — Caso dos Submarinos",
        url: "https://pt.wikipedia.org/wiki/Caso_dos_submarinos",
      },
    ],
  },
  {
    id: "operacao-tutti-frutti",
    name: "Operação Tutti Frutti",
    summary:
      "Investigação a alegado financiamento ilícito de partidos e campanhas eleitorais autárquicas " +
      "envolvendo autarcas e funcionários de vários partidos. Processo em fase de investigação.",
    start_date: "2019-02-01",
    end_date: null,
    status: "investigação",
    tags: ["autarquias", "financiamento ilícito", "corrupção"],
    entities: [],
    politicians: [],
    parties: ["PS", "PSD", "CDS-PP"],
    amount_eur: null,
    sources: [],
  },
  {
    id: "caso-edp-rendas",
    name: "Rendas da energia (EDP)",
    summary:
      "Investigação a alegado favorecimento contratual a produtores de energia renovável, " +
      "em particular à EDP, durante o mandato do ex-Ministro da Economia Manuel Pinho. " +
      "Ex-ministro constituído arguido; processo em fase de julgamento.",
    start_date: "2012-01-01",
    end_date: null,
    status: "julgamento",
    tags: ["energia", "favorecimento", "corrupção"],
    entities: ["EDP"],
    politicians: ["Manuel Pinho"],
    parties: ["PS"],
    amount_eur: null,
    sources: [
      {
        title: "Wikipédia — Manuel Pinho",
        url: "https://pt.wikipedia.org/wiki/Manuel_Pinho",
      },
    ],
  },
  {
    id: "operacao-lex",
    name: "Operação Lex",
    summary:
      "Investigação a alegada corrupção passiva e tráfico de influência no meio judicial, " +
      "envolvendo magistrados e outros operadores judiciários. Processo em fase de julgamento.",
    start_date: "2018-06-01",
    end_date: null,
    status: "julgamento",
    tags: ["justiça", "corrupção", "tráfico de influência"],
    entities: [],
    politicians: [],
    parties: [],
    amount_eur: null,
    sources: [
      {
        title: "Wikipédia — Operação Lex",
        url: "https://pt.wikipedia.org/wiki/Opera%C3%A7%C3%A3o_Lex",
      },
    ],
  },
  {
    id: "caso-vistos-gold",
    name: "Vistos Gold (Operação Labirinto)",
    summary:
      "Investigação a corrupção na concessão de autorizações de residência para investimento " +
      "(\"vistos gold\"). Resultou em condenações de funcionários do SEF e de intermediários " +
      "por corrupção passiva e ativa.",
    start_date: "2014-11-01",
    end_date: null,
    status: "condenação",
    tags: ["corrupção", "imigração", "vistos"],
    entities: ["SEF"],
    politicians: [],
    parties: [],
    amount_eur: null,
    sources: [
      {
        title: "Wikipédia — Autorização de Residência para Investimento",
        url: "https://pt.wikipedia.org/wiki/Autoriza%C3%A7%C3%A3o_de_Resid%C3%AAncia_para_Investimento",
      },
    ],
  },
];

// ─── Seed idempotente ────────────────────────────────────────────────────────

let inserted = 0;
let updated = 0;

for (const c of CASES) {
  const result = await sql`
    INSERT INTO cases (
      id, name, summary, start_date, end_date, status,
      tags, entities, politicians, parties, amount_eur, sources
    ) VALUES (
      ${c.id}, ${c.name}, ${c.summary},
      ${c.start_date}::date,
      ${c.end_date ? sql`${c.end_date}::date` : sql`NULL`},
      ${c.status},
      ${c.tags}::text[],
      ${c.entities}::text[],
      ${c.politicians}::text[],
      ${c.parties}::text[],
      ${c.amount_eur},
      ${JSON.stringify(c.sources)}::jsonb
    )
    ON CONFLICT (id) DO UPDATE SET
      name        = EXCLUDED.name,
      summary     = EXCLUDED.summary,
      start_date  = EXCLUDED.start_date,
      end_date    = EXCLUDED.end_date,
      status      = EXCLUDED.status,
      tags        = EXCLUDED.tags,
      entities    = EXCLUDED.entities,
      politicians = EXCLUDED.politicians,
      parties     = EXCLUDED.parties,
      amount_eur  = EXCLUDED.amount_eur,
      sources     = EXCLUDED.sources
    RETURNING (xmax = 0) AS was_inserted`;

  const row = (result as any[])[0];
  if (row?.was_inserted) inserted++;
  else updated++;
}

console.log(`seed-cases: ${inserted} inseridos, ${updated} atualizados (total ${CASES.length})`);
await sql.end();
