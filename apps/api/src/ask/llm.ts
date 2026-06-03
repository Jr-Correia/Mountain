import type { z } from "zod";

export interface LlmClient {
  /** Devolve JSON validado contra `schema` (planner). */
  complete<T>(opts: { system: string; user: string; schema: z.ZodType<T> }): Promise<T>;
  /** Devolve texto livre (narrador). */
  narrate(opts: { system: string; user: string }): Promise<string>;
}

/** LLM determinístico para testes: devolve o que lhe for programado. */
export class FakeLlm implements LlmClient {
  constructor(private readonly canned: { complete?: unknown; narrate?: string } = {}) {}
  async complete<T>(opts: { system: string; user: string; schema: z.ZodType<T> }): Promise<T> {
    return opts.schema.parse(this.canned.complete);
  }
  async narrate(): Promise<string> {
    return this.canned.narrate ?? "";
  }
}
