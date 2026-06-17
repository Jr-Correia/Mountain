import type { LlmClient } from "./llm";

const SYSTEM = `És um analista de dados públicos portugueses. Responde à pergunta em 2 a 4
frases factuais em PT-PT, descrevendo de forma DIRETA e ÚTIL os principais resultados
presentes nos dados (quantos são, quais os maiores, que valores).
REGRAS RÍGIDAS:
- Usa SOMENTE números que apareçam EXATAMENTE nos dados; copia-os tal como estão.
- NÃO somes, NÃO calcules totais, médias nem percentagens; não inventes valores.
- Se a pergunta pedir algo que os dados não cobrem exatamente, responde com o que os dados
  MOSTRAM (não te alongues a explicar o que falta).
- Não emitas veredictos — isto são pistas, não provas.`;

function extractNumbers(text: string): number[] {
  return [...text.matchAll(/\d[\d.\s]*(?:,\d+)?/g)]
    .map((m) => Number(m[0].replace(/[.\s]/g, "").replace(",", ".")))
    .filter((n) => Number.isFinite(n));
}
function collectSummaryNumbers(v: unknown, acc = new Set<number>()): Set<number> {
  if (typeof v === "number") acc.add(v);
  else if (Array.isArray(v)) v.forEach((x) => collectSummaryNumbers(x, acc));
  else if (v && typeof v === "object") Object.values(v).forEach((x) => collectSummaryNumbers(x, acc));
  return acc;
}
/** Cada número "grande" da narrativa (≠ ano) tem de existir nos dados (tol. 1%). */
function numbersConsistent(narrative: string, summary: unknown): boolean {
  const allowed = [...collectSummaryNumbers(summary)];
  const big = extractNumbers(narrative).filter(
    (n) => n > 100 && !(Number.isInteger(n) && n >= 1900 && n <= 2100),
  );
  return big.every((n) => allowed.some((a) => Math.abs(a - n) <= Math.max(1, a * 0.01)));
}
function templateNarrative(): string {
  return "Aqui estão os dados encontrados. Consulta as fontes abaixo para verificar.";
}

export async function narrate(opts: {
  question: string; summary: unknown; llm: LlmClient;
}): Promise<{ narrative: string; revised: boolean }> {
  const user = `Pergunta: ${opts.question}\nDados (JSON): ${JSON.stringify(opts.summary)}\nResponde.`;
  const text = (await opts.llm.narrate({ system: SYSTEM, user })).trim();
  if (!text || !numbersConsistent(text, opts.summary)) {
    return { narrative: templateNarrative(), revised: true };
  }
  return { narrative: text, revised: false };
}

const COA_SYSTEM = `És um analista de investigação de dados públicos portugueses.
Gera um ROTEIRO DE INVESTIGAÇÃO em markdown, tom imperativo (ex.: "Verificar…", "Confirmar…", "Cruzar…").
REGRAS RÍGIDAS:
- São PISTAS, não veredictos — nunca afirmes culpa, corrupção ou fraude.
- Usa SOMENTE números que apareçam EXATAMENTE nos dados; copia-os tal como estão.
- NÃO somes, NÃO calcules totais, médias nem percentagens; não inventes valores.
- Cita fontes quando disponíveis; inclui links markdown quando forem fornecidos.
- Numera os passos de verificação sugeridos.`;

/** Narrador COA — roteiro imperativo com guarda numbersConsistent. */
export async function narrateCoa(opts: {
  itemTitle: string; summary: unknown; suggestedLinks: { label: string; href: string }[]; llm: LlmClient;
}): Promise<{ narrative: string; revised: boolean }> {
  const links = opts.suggestedLinks.map((l) => `- [${l.label}](${l.href})`).join("\n");
  const user = `Item: ${opts.itemTitle}\nDados (JSON): ${JSON.stringify(opts.summary)}\nLinks sugeridos:\n${links}\nGera o roteiro.`;
  const text = (await opts.llm.narrate({ system: COA_SYSTEM, user })).trim();
  if (!text || !numbersConsistent(text, opts.summary)) {
    return {
      narrative: "Roteiro de investigação — consulta os passos numerados abaixo e verifica pelas fontes. São pistas, não veredictos.",
      revised: true,
    };
  }
  return { narrative: text, revised: false };
}

export { numbersConsistent };
