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

// ── Cliente real: Ollama-cloud via protocolo OpenAI-compatible ──────────────
type Msg = { role: "system" | "user"; content: string };

export class OllamaClient implements LlmClient {
  constructor(private cfg: { baseUrl: string; apiKey: string; model: string }) {}

  private async chat(messages: Msg[], jsonMode: boolean): Promise<string> {
    const res = await fetch(`${this.cfg.baseUrl.replace(/\/$/, "")}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.cfg.apiKey}` },
      body: JSON.stringify({
        model: this.cfg.model,
        messages,
        // Temperatura baixa: planner e narrador devem ser determinísticos e copiar os
        // valores exatos dos dados (reduz alucinação e disparos da verificação).
        temperature: 0.2,
        ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        stream: false,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const data: any = await res.json();
    return data?.choices?.[0]?.message?.content ?? "";
  }

  async complete<T>(opts: { system: string; user: string; schema: import("zod").ZodType<T> }): Promise<T> {
    const raw = await this.chat([{ role: "system", content: opts.system }, { role: "user", content: opts.user }], true);
    return opts.schema.parse(JSON.parse(extractFirstJson(raw)));
  }

  async narrate(opts: { system: string; user: string }): Promise<string> {
    return (await this.chat([{ role: "system", content: opts.system }, { role: "user", content: opts.user }], false)).trim();
  }
}

/** Apanha o primeiro objeto JSON dentro de texto (modelos às vezes embrulham). */
function extractFirstJson(s: string): string {
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  return a >= 0 && b > a ? s.slice(a, b + 1) : s;
}

/** Constrói o LLM a partir do ambiente. Sem OLLAMA_*, devolve um FakeLlm degradado. */
export function makeLlm(): LlmClient {
  const baseUrl = process.env.OLLAMA_BASE_URL;
  const apiKey = process.env.OLLAMA_API_KEY;
  const model = process.env.OLLAMA_MODEL ?? "qwen2.5:72b";
  if (baseUrl && apiKey) return new OllamaClient({ baseUrl, apiKey, model });
  console.warn("[ask] OLLAMA_* não configurado — motor em modo degradado (responde 'não sei').");
  return new FakeLlm({ complete: { capabilityId: null, params: {}, unanswerableReason: "Motor de IA não configurado (OLLAMA_*)." } });
}
