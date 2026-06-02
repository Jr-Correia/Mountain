// Análise por cima da tabela `events` para o Pilar P3 — Inteligência de Notícias.
// Consultas lidas pela rota /news (newsRoutes). Endpoints caros são envolvidos em cached().

import { sql } from "../db/client";
import { cached, ANALYSIS_TTL } from "../cache";
import { classify } from "../realtime/sources/news";

// ---------------------------------------------------------------------------
// Dicionário de entidades conhecidas (políticos/organismos PT)
// Ampliar progressivamente; a lógica de extração é um simples indexOf.
// ---------------------------------------------------------------------------
const ENTIDADES_DICT: string[] = [
  // Primeiros-ministros recentes
  "António Costa",
  "Luís Montenegro",
  "Pedro Passos Coelho",
  "José Sócrates",
  // Organismos / entidades públicas recentes no contexto de corrupção
  "Tribunal de Contas",
  "Ministério Público",
  "DCIAP",
  "PGR",
  "PJ",
  "IMPIC",
  "ANAC",
  "SNS",
  "Infraestruturas de Portugal",
  "CP",
  "TAP",
  "Galp",
  "EDP",
  "Câmara",
  "Hospital",
  "Universidade",
  "Assembleia da República",
  "Governo",
];

/** Extrai entidades presentes num texto por dicionário simples. */
export function extractEntidades(text: string): string[] {
  const found: string[] = [];
  for (const e of ENTIDADES_DICT) {
    if (text.includes(e)) found.push(e);
  }
  return found;
}

// ---------------------------------------------------------------------------
// Tipos de retorno
// ---------------------------------------------------------------------------

export interface NewsItem {
  id: string;
  source: string;
  type: string;
  title: string;
  description: string | null;
  severity: string | null;
  url: string | null;
  occurredAt: string | null;
  temas: string[];
  entidades: string[];
}

export interface ThemeCount {
  tema: string;
  count: number;
}

export interface NewsCase {
  id: string;
  tema: string;
  entidade: string | null;
  titulo: string;
  artigos: number;
  firstSeen: string;
  lastSeen: string;
  amostra: { id: string; title: string; url: string | null; occurredAt: string | null }[];
}

// ---------------------------------------------------------------------------
// listNews
// ---------------------------------------------------------------------------

export interface ListNewsParams {
  theme?: string;
  from?: string;   // ISO date
  q?: string;      // texto livre (title/description ILIKE)
  limit?: number;
}

/** Lista notícias da tabela events, classificadas por tema e com entidades extraídas. */
export async function listNews(params: ListNewsParams = {}): Promise<NewsItem[]> {
  const { theme, from, q, limit = 50 } = params;
  const lim = Math.min(Number(limit) || 50, 200);

  // Condições dinâmicas — construção manual segura com sql template
  let rows: any[];

  if (from && q && theme) {
    rows = await sql`
      SELECT id, source, type, title, description, severity, url, occurred_at, raw
      FROM events
      WHERE type IN ('notícia','alerta-corrupção')
        AND occurred_at >= ${from}
        AND (title ILIKE ${"%" + q + "%"} OR description ILIKE ${"%" + q + "%"})
      ORDER BY occurred_at DESC NULLS LAST
      LIMIT ${lim}
    `;
  } else if (from && q) {
    rows = await sql`
      SELECT id, source, type, title, description, severity, url, occurred_at, raw
      FROM events
      WHERE type IN ('notícia','alerta-corrupção')
        AND occurred_at >= ${from}
        AND (title ILIKE ${"%" + q + "%"} OR description ILIKE ${"%" + q + "%"})
      ORDER BY occurred_at DESC NULLS LAST
      LIMIT ${lim}
    `;
  } else if (from && theme) {
    rows = await sql`
      SELECT id, source, type, title, description, severity, url, occurred_at, raw
      FROM events
      WHERE type IN ('notícia','alerta-corrupção')
        AND occurred_at >= ${from}
      ORDER BY occurred_at DESC NULLS LAST
      LIMIT ${lim}
    `;
  } else if (q && theme) {
    rows = await sql`
      SELECT id, source, type, title, description, severity, url, occurred_at, raw
      FROM events
      WHERE type IN ('notícia','alerta-corrupção')
        AND (title ILIKE ${"%" + q + "%"} OR description ILIKE ${"%" + q + "%"})
      ORDER BY occurred_at DESC NULLS LAST
      LIMIT ${lim}
    `;
  } else if (from) {
    rows = await sql`
      SELECT id, source, type, title, description, severity, url, occurred_at, raw
      FROM events
      WHERE type IN ('notícia','alerta-corrupção')
        AND occurred_at >= ${from}
      ORDER BY occurred_at DESC NULLS LAST
      LIMIT ${lim}
    `;
  } else if (q) {
    rows = await sql`
      SELECT id, source, type, title, description, severity, url, occurred_at, raw
      FROM events
      WHERE type IN ('notícia','alerta-corrupção')
        AND (title ILIKE ${"%" + q + "%"} OR description ILIKE ${"%" + q + "%"})
      ORDER BY occurred_at DESC NULLS LAST
      LIMIT ${lim}
    `;
  } else {
    rows = await sql`
      SELECT id, source, type, title, description, severity, url, occurred_at, raw
      FROM events
      WHERE type IN ('notícia','alerta-corrupção')
      ORDER BY occurred_at DESC NULLS LAST
      LIMIT ${lim}
    `;
  }

  const items: NewsItem[] = rows.map((r: any) => {
    // Temas: preferir os já calculados no raw (ingestão recente), recalcular se ausente
    const rawTemas: string[] =
      r.raw && typeof r.raw === "object" && Array.isArray((r.raw as any).temas)
        ? (r.raw as any).temas
        : classify(r.title ?? "", r.description ?? "");

    const entidades = extractEntidades((r.title ?? "") + " " + (r.description ?? ""));

    return {
      id: r.id,
      source: r.source,
      type: r.type,
      title: r.title,
      description: r.description ?? null,
      severity: r.severity ?? null,
      url: r.url ?? null,
      occurredAt: r.occurred_at ? new Date(r.occurred_at).toISOString() : null,
      temas: rawTemas,
      entidades,
    };
  });

  // Filtro por tema em memória (simples; a tabela não tem coluna tema indexada)
  if (theme) {
    return items.filter((n) => n.temas.includes(theme));
  }
  return items;
}

// ---------------------------------------------------------------------------
// themeCounts
// ---------------------------------------------------------------------------

export interface ThemeCountsParams {
  from?: string;
  to?: string;
}

/**
 * Contagem de notícias por tema (mapa de calor mediático).
 * Carrega os títulos/descrições do período e aplica classify() em memória
 * para não exigir coluna indexada na DB.
 */
export async function themeCounts(params: ThemeCountsParams = {}): Promise<ThemeCount[]> {
  return cached(`news:themeCounts:${params.from ?? ""}:${params.to ?? ""}`, ANALYSIS_TTL, async () => {
    let rows: any[];
    if (params.from && params.to) {
      rows = await sql`
        SELECT title, description FROM events
        WHERE type IN ('notícia','alerta-corrupção')
          AND occurred_at >= ${params.from} AND occurred_at <= ${params.to}
      `;
    } else if (params.from) {
      rows = await sql`
        SELECT title, description FROM events
        WHERE type IN ('notícia','alerta-corrupção')
          AND occurred_at >= ${params.from}
      `;
    } else if (params.to) {
      rows = await sql`
        SELECT title, description FROM events
        WHERE type IN ('notícia','alerta-corrupção')
          AND occurred_at <= ${params.to}
      `;
    } else {
      rows = await sql`
        SELECT title, description FROM events
        WHERE type IN ('notícia','alerta-corrupção')
      `;
    }

    const counts: Record<string, number> = {};
    for (const r of rows) {
      const temas = classify(r.title ?? "", r.description ?? "");
      for (const t of temas) {
        counts[t] = (counts[t] ?? 0) + 1;
      }
    }

    return (Object.entries(counts) as [string, number][])
      .sort((a, b) => b[1] - a[1])
      .map(([tema, count]) => ({ tema, count }));
  });
}

// ---------------------------------------------------------------------------
// detectCases — clustering leve tema+entidade ao longo do tempo
// ---------------------------------------------------------------------------

/**
 * Agrupa notícias por tema+entidade num "caso" heurístico.
 * Critério: mesma (tema, entidade) com >= 2 artigos. Devolve ordenado por
 * número de artigos descendente.
 */
export async function detectCases(): Promise<NewsCase[]> {
  return cached("news:cases", ANALYSIS_TTL, async () => {
    // Carregamos as últimas 2000 notícias (janela razoável sem sobrecarregar)
    const rows = await sql`
      SELECT id, title, description, url, occurred_at
      FROM events
      WHERE type IN ('notícia','alerta-corrupção')
      ORDER BY occurred_at DESC NULLS LAST
      LIMIT 2000
    `;

    // Mapa: "tema::entidade" → lista de artigos
    const map = new Map<
      string,
      { id: string; title: string; url: string | null; occurredAt: string | null }[]
    >();

    for (const r of rows as any[]) {
      const temas = classify(r.title ?? "", r.description ?? "");
      const entidades = extractEntidades((r.title ?? "") + " " + (r.description ?? ""));
      const occurredAt = r.occurred_at ? new Date(r.occurred_at).toISOString() : null;
      const art = { id: r.id, title: r.title ?? "", url: r.url ?? null, occurredAt };

      // Insere em todos os cruzamentos (tema, entidade)
      for (const tema of temas) {
        // Também regista sem entidade específica para capturar temas gerais
        const keys = entidades.length > 0
          ? entidades.map((e) => `${tema}::${e}`)
          : [`${tema}::`];
        for (const key of keys) {
          if (!map.has(key)) map.set(key, []);
          map.get(key)!.push(art);
        }
      }
    }

    const cases: NewsCase[] = [];
    for (const [key, arts] of map.entries()) {
      if (arts.length < 2) continue;
      const [tema, entidade] = key.split("::");
      const sorted = [...arts].sort((a, b) =>
        (a.occurredAt ?? "") < (b.occurredAt ?? "") ? -1 : 1,
      );
      const firstSeen = sorted[0].occurredAt ?? "";
      const lastSeen = sorted[sorted.length - 1].occurredAt ?? "";

      // Título representativo: o artigo mais recente
      const titulo = sorted[sorted.length - 1].title;

      cases.push({
        id: `case::${key}`,
        tema,
        entidade: entidade || null,
        titulo,
        artigos: arts.length,
        firstSeen,
        lastSeen,
        amostra: sorted.slice(-5).reverse(), // até 5 artigos mais recentes
      });
    }

    return cases.sort((a, b) => b.artigos - a.artigos);
  });
}
