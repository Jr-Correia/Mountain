import { z } from "zod";
import type { Capability } from "../../src/ask/capability";
import type { LlmClient } from "../../src/ask/llm";

export const fakeCap: Capability<{ ano: number }> = {
  id: "teste",
  description: "Devolve dados de um ano",
  params: z.object({ ano: z.number() }),
  examples: ["o que houve em 2017?"],
  async run(p) {
    return {
      summary: { ano: p.ano, total: 1500 },
      sources: [{ kind: "government", id: "g1", label: "Governo" }],
      viz: { kind: "kpi", data: p.ano },
    };
  },
};

/** LLM de teste que devolve respostas `complete` por ordem (fila), validadas pelo schema.
 *  Útil para fluxos com várias chamadas (ex.: gerar → verificar → re-verificar).
 *  Assinatura idêntica à do FakeLlm para casar com a interface LlmClient. */
export class ScriptedLlm implements LlmClient {
  private i = 0;
  constructor(private readonly completes: unknown[], private readonly narrative = "") {}
  async complete<T>(opts: { system: string; user: string; schema: z.ZodType<T> }): Promise<T> {
    const v = this.completes[Math.min(this.i, this.completes.length - 1)];
    this.i++;
    return opts.schema.parse(v);
  }
  async narrate(): Promise<string> { return this.narrative; }
}
