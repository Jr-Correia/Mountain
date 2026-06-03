/**
 * Seed idempotente de catástrofes históricas portuguesas.
 * Insere na tabela `events` com historic=true.
 * Uso: bun run apps/api/scripts/seed-historic-events.ts
 */

import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL não definido");

const sql = postgres(url, { onnotice: () => {} });

interface HistoricEvent {
  id: string;
  source: string;
  type: string;
  title: string;
  description: string;
  severity: string;
  lat: number | null;
  lng: number | null;
  region: string;
  district: string | null;
  municipality: string | null;
  occurred_at: string;
  url: string | null;
  metric_value: number | null;
  metric_unit: string | null;
}

const EVENTS: HistoricEvent[] = [
  {
    id: "hist-1755-lisboa",
    source: "histórico",
    type: "sismo",
    title: "Terramoto de Lisboa (1755)",
    description:
      "Terramoto seguido de tsunami e incêndios; dezenas de milhar de mortos; destruiu grande parte de Lisboa. Um dos maiores desastres naturais da história europeia.",
    severity: "vermelho",
    lat: 36.0,
    lng: -11.0,
    region: "Lisboa",
    district: "Lisboa",
    municipality: null,
    occurred_at: "1755-11-01T09:40:00Z",
    url: "https://pt.wikipedia.org/wiki/Terramoto_de_Lisboa_de_1755",
    metric_value: 8.5,
    metric_unit: "Richter (est.)",
  },
  {
    id: "hist-1909-benavente",
    source: "histórico",
    type: "sismo",
    title: "Sismo de Benavente (1909)",
    description:
      "Sismo que devastou a vila de Benavente e localidades próximas na região de Santarém, causando numerosas vítimas e destruição de habitações.",
    severity: "vermelho",
    lat: 38.98,
    lng: -8.81,
    region: "Santarém",
    district: "Santarém",
    municipality: "Benavente",
    occurred_at: "1909-04-23T05:23:00Z",
    url: "https://pt.wikipedia.org/wiki/Sismo_de_Benavente_de_1909",
    metric_value: 6.0,
    metric_unit: "Richter",
  },
  {
    id: "hist-1969-cabo-sao-vicente",
    source: "histórico",
    type: "sismo",
    title: "Sismo do Cabo de São Vicente (1969)",
    description:
      "Sismo com epicentro na região do Cabo de São Vicente, sentido em Portugal continental e Marrocos. Um dos maiores sismos atlânticos do século XX.",
    severity: "vermelho",
    lat: 36.0,
    lng: -10.8,
    region: "Algarve/Lisboa",
    district: "Faro",
    municipality: null,
    occurred_at: "1969-02-28T02:40:00Z",
    url: "https://pt.wikipedia.org/wiki/Sismo_de_1969_em_Portugal",
    metric_value: 7.8,
    metric_unit: "Richter",
  },
  {
    id: "hist-1980-acores-terceira",
    source: "histórico",
    type: "sismo",
    title: "Sismo dos Açores — Terceira (1980)",
    description:
      "Sismo que afetou gravemente a ilha Terceira e outras ilhas do grupo Central dos Açores, causando dezenas de mortos e milhares de desalojados.",
    severity: "vermelho",
    lat: 38.73,
    lng: -27.22,
    region: "Açores",
    district: "Angra do Heroísmo",
    municipality: null,
    occurred_at: "1980-01-01T16:42:00Z",
    url: "https://pt.wikipedia.org/wiki/Sismo_dos_A%C3%A7ores_de_1980",
    metric_value: 7.2,
    metric_unit: "Richter",
  },
  {
    id: "hist-1998-acores-faial-pico",
    source: "histórico",
    type: "sismo",
    title: "Sismo/Crise sísmica Açores — Faial/Pico (1998)",
    description:
      "Crise sísmica que afetou as ilhas do Faial e Pico, causando 9 mortos, centenas de feridos e danos avultados em habitações.",
    severity: "vermelho",
    lat: 38.55,
    lng: -28.7,
    region: "Açores",
    district: "Horta",
    municipality: null,
    occurred_at: "1998-07-09T05:19:00Z",
    url: "https://pt.wikipedia.org/wiki/Sismo_dos_A%C3%A7ores_de_1998",
    metric_value: 6.2,
    metric_unit: "Richter",
  },
  {
    id: "hist-1967-cheias-lisboa",
    source: "histórico",
    type: "cheia",
    title: "Cheias de Lisboa (1967)",
    description:
      "Inundações repentinas na região de Lisboa, após chuvas torrenciais, com estimativa de 500 mortos. Afetou sobretudo concelhos como Loures e Odivelas.",
    severity: "vermelho",
    lat: 38.75,
    lng: -9.15,
    region: "Lisboa",
    district: "Lisboa",
    municipality: null,
    occurred_at: "1967-11-25T00:00:00Z",
    url: "https://pt.wikipedia.org/wiki/Cheias_de_1967_em_Lisboa",
    metric_value: 500,
    metric_unit: "mortos (est.)",
  },
  {
    id: "hist-2003-incendios-portugal",
    source: "histórico",
    type: "incêndio",
    title: "Grandes Incêndios de 2003",
    description:
      "Ano com a maior área ardida registada em Portugal continental, afetando vastas regiões do interior centro e norte. Condições de calor extremo e vento agravaram a situação.",
    severity: "vermelho",
    lat: 39.7,
    lng: -8.0,
    region: "Portugal",
    district: null,
    municipality: null,
    occurred_at: "2003-08-01T00:00:00Z",
    url: "https://pt.wikipedia.org/wiki/Inc%C3%AAndios_florestais_em_Portugal_em_2003",
    metric_value: 425000,
    metric_unit: "hectares",
  },
  {
    id: "hist-2005-incendios-portugal",
    source: "histórico",
    type: "incêndio",
    title: "Grandes Incêndios de 2005",
    description:
      "Segundo ano com maior área ardida registada em Portugal, após o recorde de 2003. Vaga de calor intensa e vento forte favoreceram a propagação.",
    severity: "vermelho",
    lat: 39.7,
    lng: -8.0,
    region: "Portugal",
    district: null,
    municipality: null,
    occurred_at: "2005-08-01T00:00:00Z",
    url: "https://pt.wikipedia.org/wiki/Inc%C3%AAndios_florestais_em_Portugal_em_2005",
    metric_value: 339000,
    metric_unit: "hectares",
  },
  {
    id: "hist-2017-pedrogao-grande",
    source: "histórico",
    type: "incêndio",
    title: "Incêndios de Pedrógão Grande (junho 2017)",
    description:
      "O incêndio mais mortífero de Portugal, com 64 vítimas mortais (maioria em estradas) e cerca de 50 mil hectares ardidos. Tornou-se símbolo de falhas no sistema de proteção civil.",
    severity: "vermelho",
    lat: 39.93,
    lng: -8.15,
    region: "Leiria",
    district: "Leiria",
    municipality: "Pedrógão Grande",
    occurred_at: "2017-06-17T00:00:00Z",
    url: "https://pt.wikipedia.org/wiki/Inc%C3%AAndio_de_Pedr%C3%B3g%C3%A3o_Grande",
    metric_value: 64,
    metric_unit: "mortos",
  },
  {
    id: "hist-2017-incendios-outubro",
    source: "histórico",
    type: "incêndio",
    title: "Incêndios de outubro de 2017",
    description:
      "Segunda vaga devastadora de incêndios em 2017, com 49 mortos e dezenas de concelhos afetados no centro de Portugal, coincidindo com a passagem do furacão Ophelia.",
    severity: "vermelho",
    lat: 40.0,
    lng: -8.2,
    region: "Centro",
    district: null,
    municipality: null,
    occurred_at: "2017-10-15T00:00:00Z",
    url: "https://pt.wikipedia.org/wiki/Inc%C3%AAndios_florestais_em_Portugal_em_outubro_de_2017",
    metric_value: 49,
    metric_unit: "mortos",
  },
];

async function seed() {
  console.log(`A inserir ${EVENTS.length} eventos históricos…`);

  for (const ev of EVENTS) {
    await sql`
      INSERT INTO events (
        id, source, type, title, description, severity,
        lat, lng, region, district, municipality,
        occurred_at, url, raw,
        metric_value, metric_unit, historic
      ) VALUES (
        ${ev.id},
        ${ev.source},
        ${ev.type},
        ${ev.title},
        ${ev.description},
        ${ev.severity},
        ${ev.lat},
        ${ev.lng},
        ${ev.region},
        ${ev.district},
        ${ev.municipality},
        ${ev.occurred_at}::timestamptz,
        ${ev.url},
        ${{}}::jsonb,
        ${ev.metric_value},
        ${ev.metric_unit},
        true
      )
      ON CONFLICT (id) DO UPDATE SET
        title        = EXCLUDED.title,
        description  = EXCLUDED.description,
        severity     = EXCLUDED.severity,
        lat          = EXCLUDED.lat,
        lng          = EXCLUDED.lng,
        region       = EXCLUDED.region,
        district     = EXCLUDED.district,
        municipality = EXCLUDED.municipality,
        occurred_at  = EXCLUDED.occurred_at,
        url          = EXCLUDED.url,
        metric_value = EXCLUDED.metric_value,
        metric_unit  = EXCLUDED.metric_unit,
        historic     = true
    `;
    console.log(`  ✓ ${ev.id}`);
  }

  console.log("Seed concluído.");
  await sql.end();
}

seed().catch((err) => {
  console.error("Erro no seed:", err);
  process.exit(1);
});
