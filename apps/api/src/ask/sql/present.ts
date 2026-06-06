import { z } from "zod";
import type { LlmClient } from "../llm";

export interface ColumnProfile {
  name: string; type: string; nDistinct: number; nNulls: number;
  min?: number | null; max?: number | null;
}

const NUMERIC = /^-?\d+(\.\d+)?$/;

/** Perfil das colunas sobre TODAS as linhas (não só amostra) + 3 linhas de forma. */
export function profileRows(rows: Record<string, unknown>[]): {
  columns: ColumnProfile[]; sampleRows: Record<string, unknown>[];
} {
  const names = rows.length ? Object.keys(rows[0]) : [];
  const columns = names.map((name) => {
    const vals = rows.map((r) => r[name]);
    const nonNull = vals.filter((v) => v !== null && v !== undefined);
    const numericLike = nonNull.length > 0 && nonNull.every((v) => NUMERIC.test(String(v)));
    const type = nonNull.length === 0 ? "null" : numericLike ? "number" : typeof nonNull[0];
    const distinct = new Set(nonNull.map((v) => String(v)));
    const prof: ColumnProfile = { name, type, nDistinct: distinct.size, nNulls: vals.length - nonNull.length };
    if (numericLike) {
      const nums = nonNull.map((v) => Number(v));
      prof.min = Math.min(...nums); prof.max = Math.max(...nums);
    }
    return prof;
  });
  return { columns, sampleRows: rows.slice(0, 3) };
}

const presentSchema = z.object({ html: z.string() });

const SYSTEM = `És um designer de visualização de dados. Recebes uma pergunta e o PERFIL de
um resultado (colunas, tipos, nº de distintos, min/max) + 2-3 linhas de amostra.
Geras UM documento de HTML/CSS/JS VANILLA (sem libs, sem rede) que desenha os dados.
REGRAS RÍGIDAS:
- Desenha SEMPRE a partir de window.DATA (um array com TODAS as linhas, não só as amostras).
- NUNCA escrevas números à mão nem recalcules totais/percentagens fora de window.DATA.
- Eixos numéricos começam em 0 (salvo justificação clara). Sem enganos de escala.
- Escolhe a viz adequada ao PERFIL (não à amostra): barras, linha, tabela, kpi, etc.
- TEMA ESCURO obrigatório: o documento já tem fundo escuro (var(--bg)). NÃO definas fundos
  brancos/claros; usa fundos transparentes e SÓ as variáveis de tema para cores e texto
  (--bg, --ink, --muted, --accent, --good, --bad). Barras/linhas/texto em var(--ink)/var(--accent).
- Acessível: aria-label em SVG/canvas. Auto-contido. Responsivo.
Responde APENAS com JSON: {"html": "<…>"}.`;

/** Aceita só HTML com pelo menos uma tag de bloco; strippa fences markdown. SÓ qualidade. */
function sanityHtml(raw: string): string | null {
  let h = raw.trim().replace(/^```[a-z]*\n?/i, "").replace(/```$/i, "").trim();
  if (!/<(div|svg|canvas|table|main|section|article|body|ul|ol)\b/i.test(h)) return null;
  return h;
}

/** Gera a apresentação. Devolve null (→ fallback determinístico) em rows vazias, sanity falha, ou erro. */
export async function generatePresentation(opts: {
  question: string; rows: Record<string, unknown>[]; llm: LlmClient;
}): Promise<{ html: string } | null> {
  if (opts.rows.length === 0) return null;
  const { columns, sampleRows } = profileRows(opts.rows);
  const user = `Pergunta: ${opts.question}\nPerfil das colunas: ${JSON.stringify(columns)}\nAmostra (forma): ${JSON.stringify(sampleRows)}`;
  const raw = await opts.llm.complete({ system: SYSTEM, user, schema: presentSchema });
  const html = sanityHtml(raw.html);
  return html ? { html } : null;
}
