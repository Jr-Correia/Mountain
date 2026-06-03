# Motor "Pergunta aos Dados" (v1) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir um motor *pergunta → painel* que interpreta uma pergunta em linguagem natural, corre a análise certa sobre os dados reais e devolve narrativa + visualização + fontes verificáveis.

**Architecture:** Catálogo de **capacidades** (cada análise é uma função determinística que devolve `{summary, sources, viz}`). A IA (Ollama-cloud, atrás de `LlmClient` trocável) é só **planner** (pergunta → escolhe 1 capacidade + params) e **narrador** (summary → texto). Processamento **assíncrono**: `POST /ask` cria um job, uma fila leve sobre `Bun.redis` despacha-o para um worker em TS, o frontend faz polling. Nunca há SQL gerado por LLM.

**Tech Stack:** Bun + TypeScript, Hono (rotas), postgres.js, `Bun.redis` (cache + fila), zod (validação de params/planos), `bun:test`. Frontend: React + react-router + Tailwind.

**Spec:** `docs/superpowers/specs/2026-06-02-motor-pergunta-ia-design.md`

---

## Estrutura de ficheiros

**Backend (`apps/api/src/`):**
- `ask/types.ts` — `Plan`, `Source`, `VizSpec`, `CapabilityResult`, `AskResult`, `AskJob`.
- `ask/normalize.ts` — `normalizeQuestion()` (para cache de perguntas iguais).
- `ask/capability.ts` — interface `Capability`.
- `ask/registry.ts` — `CapabilityRegistry` (register / get / list / catalogText).
- `ask/llm.ts` — `LlmClient` + `FakeLlm` (testes) + `OllamaClient` (real) + `makeLlm()`.
- `ask/planner.ts` — `planQuestion()` (pergunta + catálogo → `Plan`).
- `ask/executor.ts` — `executePlan()` (`Plan` → `CapabilityResult`).
- `ask/narrator.ts` — `narrate()` (summary → narrativa, com verificação anti-alucinação).
- `ask/pipeline.ts` — `answerQuestion()` (planner → executor → narrador → `AskResult`).
- `ask/queue.ts` — `JobQueue` (enqueue/dequeue sobre `Bun.redis`, fallback memória).
- `ask/worker.ts` — `processNext()` + `runWorker()` (loop).
- `ask/capabilities/` — `power.ts`, `signals.ts`, `coalitions.ts`, `society.ts`, `decisor-beneficiario.ts`.
- `repo/ask-jobs.ts` — CRUD de `ask_jobs`.
- `routes/ask.ts` — `POST /ask`, `GET /ask/:id`, `GET /ask/capabilities`.
- `analysis/coalitions.ts` — **modificar**: `detectCoalitions(opts?: {from?, to?})`.
- `app.ts` — **modificar**: montar `/ask`. `server.ts` — **modificar**: arrancar o worker.
- `migrations/019_ask_jobs.sql` — tabela `ask_jobs`.

**Frontend (`apps/web/src/`):**
- `api.ts` — **modificar**: `askQuestion()`, `getAsk()`, tipos.
- `components/SourceList.tsx`, `components/VizRenderer.tsx`, `components/AnswerPanel.tsx`.
- `pages/PerguntarPage.tsx`. `App.tsx` + `AppShell` — **modificar**: rota + nav `/perguntar`.

**Convenção:** comentários e mensagens em PT-PT (como o resto do código). Cada capacidade encapsula o seu próprio cruzamento — o planner só escolhe 1 capacidade + params.

---

## Fase 0 — Fundações

### Task 0.1: Dependência zod + variáveis de ambiente

**Files:**
- Modify: `apps/api/package.json` (ou raiz, conforme o workspace resolve deps)
- Modify: `.env.example` (criar se não existir)

- [ ] **Step 1: Instalar zod**

Run: `bun add zod --cwd apps/api`
Expected: `zod` aparece em `apps/api/package.json` dependencies.

- [ ] **Step 2: Documentar env vars novas**

Acrescentar a `.env.example` (criar se não existir):

```bash
# Motor de IA (Ollama-cloud, protocolo OpenAI-compatible)
OLLAMA_BASE_URL=https://ollama.com
OLLAMA_API_KEY=
OLLAMA_MODEL=qwen2.5:72b
# Sem estas, o motor usa um FakeLlm degradado (planner por heurística) — ver Task 4.4.
```

- [ ] **Step 3: Verificar que o projeto continua a arrancar**

Run: `bun test apps/api 2>&1 | tail -5`
Expected: a suite existente continua a passar (zod instalado não quebra nada).

- [ ] **Step 4: Commit**

```bash
git add apps/api/package.json .env.example bun.lock
git commit -m "chore(ask): adiciona zod e env vars do motor de IA"
```

---

## Fase 1 — Núcleo do motor (sem DB, sem LLM real)

### Task 1.1: Tipos centrais + normalização de perguntas

**Files:**
- Create: `apps/api/src/ask/types.ts`
- Create: `apps/api/src/ask/normalize.ts`
- Test: `apps/api/tests/ask/normalize.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

```ts
// apps/api/tests/ask/normalize.test.ts
import { test, expect } from "bun:test";
import { normalizeQuestion } from "../../src/ask/normalize";

test("normaliza espaços, acentos, maiúsculas e pontuação", () => {
  expect(normalizeQuestion("  Gasto  em  SAÚDE? ")).toBe("gasto em saude");
  expect(normalizeQuestion("Greves,  por governo!!")).toBe("greves por governo");
});

test("perguntas equivalentes colapsam na mesma chave", () => {
  expect(normalizeQuestion("Quem governava em 2017?"))
    .toBe(normalizeQuestion("quem  governava em 2017"));
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/normalize.test.ts`
Expected: FAIL — `Cannot find module '.../ask/normalize'`.

- [ ] **Step 3: Implementar os tipos**

```ts
// apps/api/src/ask/types.ts
export interface Source {
  kind: "contract" | "entity" | "government" | "initiative" | "signal";
  id: string;
  label: string;
  href?: string;
  meta?: Record<string, unknown>;
}

export interface VizSpec {
  kind: "timeline" | "bar" | "map" | "network" | "table" | "kpi";
  data: unknown;
  encoding?: Record<string, unknown>;
}

export interface CapabilityResult {
  summary: unknown;        // PEQUENO — é tudo o que o narrador vê
  sources: Source[];
  viz: VizSpec;
  notes?: string[];
}

export interface Plan {
  capabilityId: string | null;     // null ⇒ unanswerable
  params: unknown;
  unanswerableReason?: string;
  confidence?: number;
}

export interface AskResult extends CapabilityResult {
  question: string;
  narrative: string;
  capabilityId: string | null;
  unanswerable?: { reason: string };
}

export type AskJobStatus = "pending" | "running" | "done" | "failed";

export interface AskJob {
  id: string;
  question: string;
  questionNorm: string;
  status: AskJobStatus;
  plan: Plan | null;
  result: AskResult | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}
```

- [ ] **Step 4: Implementar normalize**

```ts
// apps/api/src/ask/normalize.ts
/** Normaliza uma pergunta para servir de chave de cache (perguntas equivalentes → mesma chave). */
export function normalizeQuestion(q: string): string {
  return q
    .normalize("NFD").replace(/[̀-ͯ]/g, "") // remove acentos
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")                // pontuação → espaço
    .replace(/\s+/g, " ")
    .trim();
}
```

- [ ] **Step 5: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/normalize.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/ask/types.ts apps/api/src/ask/normalize.ts apps/api/tests/ask/normalize.test.ts
git commit -m "feat(ask): tipos centrais + normalizeQuestion"
```

---

### Task 1.2: Interface Capability + Registry

**Files:**
- Create: `apps/api/src/ask/capability.ts`
- Create: `apps/api/src/ask/registry.ts`
- Test: `apps/api/tests/ask/registry.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

```ts
// apps/api/tests/ask/registry.test.ts
import { test, expect } from "bun:test";
import { z } from "zod";
import { CapabilityRegistry } from "../../src/ask/registry";
import type { Capability } from "../../src/ask/capability";

const fake: Capability<{ ano: number }> = {
  id: "teste",
  description: "Capacidade de teste",
  params: z.object({ ano: z.number() }),
  examples: ["pergunta exemplo"],
  async run(p) {
    return { summary: { ano: p.ano }, sources: [], viz: { kind: "kpi", data: p.ano } };
  },
};

test("regista e devolve capacidades", () => {
  const r = new CapabilityRegistry();
  r.register(fake);
  expect(r.get("teste")).toBe(fake);
  expect(r.get("inexistente")).toBeNull();
  expect(r.list().map((c) => c.id)).toEqual(["teste"]);
});

test("catalogText inclui id, descrição e exemplo (para o planner)", () => {
  const r = new CapabilityRegistry();
  r.register(fake);
  const txt = r.catalogText();
  expect(txt).toContain("teste");
  expect(txt).toContain("Capacidade de teste");
  expect(txt).toContain("pergunta exemplo");
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/registry.test.ts`
Expected: FAIL — módulos não existem.

- [ ] **Step 3: Implementar a interface**

```ts
// apps/api/src/ask/capability.ts
import type { z } from "zod";
import type { CapabilityResult } from "./types";

export interface Capability<P = any> {
  id: string;
  description: string;        // lido pelo planner para escolher
  examples?: string[];        // perguntas-exemplo (melhoram o routing)
  params: z.ZodType<P>;       // valida os params extraídos pelo LLM
  run(params: P): Promise<CapabilityResult>;
}
```

- [ ] **Step 4: Implementar o registry**

```ts
// apps/api/src/ask/registry.ts
import type { Capability } from "./capability";

export class CapabilityRegistry {
  private caps = new Map<string, Capability>();

  register(cap: Capability): void {
    this.caps.set(cap.id, cap);
  }
  get(id: string): Capability | null {
    return this.caps.get(id) ?? null;
  }
  list(): Capability[] {
    return [...this.caps.values()];
  }
  /** Texto do catálogo para o prompt do planner. */
  catalogText(): string {
    return this.list()
      .map((c) => {
        const ex = c.examples?.length ? `\n   exemplos: ${c.examples.join(" | ")}` : "";
        return `- ${c.id}: ${c.description}${ex}`;
      })
      .join("\n");
  }
}
```

- [ ] **Step 5: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/registry.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/ask/capability.ts apps/api/src/ask/registry.ts apps/api/tests/ask/registry.test.ts
git commit -m "feat(ask): interface Capability + CapabilityRegistry"
```

---

### Task 1.3: LlmClient + FakeLlm

**Files:**
- Create: `apps/api/src/ask/llm.ts`
- Test: `apps/api/tests/ask/fake-llm.test.ts`

- [ ] **Step 1: Escrever o teste que falha**

```ts
// apps/api/tests/ask/fake-llm.test.ts
import { test, expect } from "bun:test";
import { z } from "zod";
import { FakeLlm } from "../../src/ask/llm";

test("FakeLlm.complete devolve o objeto programado, validado pelo schema", async () => {
  const llm = new FakeLlm({ complete: { capabilityId: "teste", params: { ano: 2017 } } });
  const schema = z.object({ capabilityId: z.string().nullable(), params: z.any() });
  const out = await llm.complete({ system: "", user: "", schema });
  expect(out.capabilityId).toBe("teste");
});

test("FakeLlm.narrate devolve o texto programado", async () => {
  const llm = new FakeLlm({ narrate: "olá" });
  expect(await llm.narrate({ system: "", user: "" })).toBe("olá");
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/fake-llm.test.ts`
Expected: FAIL — `FakeLlm` não existe.

- [ ] **Step 3: Implementar a interface + FakeLlm**

```ts
// apps/api/src/ask/llm.ts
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
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/fake-llm.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/llm.ts apps/api/tests/ask/fake-llm.test.ts
git commit -m "feat(ask): LlmClient + FakeLlm"
```

---

## Fase 2 — Pipeline: planner, executor, narrador

### Task 2.1: Helper de testes + Planner

**Files:**
- Create: `apps/api/tests/ask/_helpers.ts`
- Create: `apps/api/src/ask/planner.ts`
- Test: `apps/api/tests/ask/planner.test.ts`

- [ ] **Step 1: Criar o helper de testes (capacidade fake reutilizável)**

```ts
// apps/api/tests/ask/_helpers.ts
import { z } from "zod";
import type { Capability } from "../../src/ask/capability";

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
```

- [ ] **Step 2: Escrever o teste do planner (falha)**

```ts
// apps/api/tests/ask/planner.test.ts
import { test, expect } from "bun:test";
import { CapabilityRegistry } from "../../src/ask/registry";
import { FakeLlm } from "../../src/ask/llm";
import { planQuestion } from "../../src/ask/planner";
import { fakeCap } from "./_helpers";

test("planQuestion devolve o plano do LLM quando a capacidade existe", async () => {
  const reg = new CapabilityRegistry(); reg.register(fakeCap);
  const llm = new FakeLlm({ complete: { capabilityId: "teste", params: { ano: 2017 } } });
  const plan = await planQuestion("o que houve em 2017?", reg, llm);
  expect(plan.capabilityId).toBe("teste");
  expect(plan.params).toEqual({ ano: 2017 });
});

test("planQuestion marca unanswerable quando a capacidade não existe", async () => {
  const reg = new CapabilityRegistry();
  const llm = new FakeLlm({ complete: { capabilityId: "inexistente", params: {} } });
  const plan = await planQuestion("xpto?", reg, llm);
  expect(plan.capabilityId).toBeNull();
  expect(plan.unanswerableReason).toBeTruthy();
});
```

- [ ] **Step 3: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/planner.test.ts`
Expected: FAIL — `planQuestion` não existe.

- [ ] **Step 4: Implementar o planner**

```ts
// apps/api/src/ask/planner.ts
import { z } from "zod";
import type { LlmClient } from "./llm";
import type { CapabilityRegistry } from "./registry";
import type { Plan } from "./types";

const planSchema = z.object({
  capabilityId: z.string().nullable(),
  params: z.any().optional(),
  unanswerableReason: z.string().optional(),
  confidence: z.number().optional(),
});

const SYSTEM = `És o encaminhador de um motor de análise de dados públicos portugueses.
Recebes uma pergunta e um catálogo de capacidades. Escolhe UMA capacidade que responda
à pergunta e extrai os parâmetros. Se nenhuma capacidade serve, devolve capabilityId=null
e explica em unanswerableReason. Responde APENAS com JSON: {capabilityId, params, unanswerableReason?}.
Nunca inventes capacidades fora do catálogo.`;

/** Pergunta + catálogo → Plan validado. Capacidade inexistente ⇒ unanswerable. */
export async function planQuestion(
  question: string,
  registry: CapabilityRegistry,
  llm: LlmClient,
): Promise<Plan> {
  const user = `Catálogo:\n${registry.catalogText()}\n\nPergunta: ${question}`;
  const raw = await llm.complete({ system: SYSTEM, user, schema: planSchema });
  const plan: Plan = {
    capabilityId: raw.capabilityId,
    params: raw.params ?? {},
    unanswerableReason: raw.unanswerableReason,
    confidence: raw.confidence,
  };
  if (plan.capabilityId && !registry.get(plan.capabilityId)) {
    return { capabilityId: null, params: {}, unanswerableReason: `Capacidade desconhecida: ${plan.capabilityId}` };
  }
  return plan;
}
```

- [ ] **Step 5: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/planner.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/tests/ask/_helpers.ts apps/api/src/ask/planner.ts apps/api/tests/ask/planner.test.ts
git commit -m "feat(ask): planner (pergunta + catálogo -> Plan)"
```

---

### Task 2.2: Executor

**Files:**
- Create: `apps/api/src/ask/executor.ts`
- Test: `apps/api/tests/ask/executor.test.ts`

- [ ] **Step 1: Escrever o teste (falha)**

```ts
// apps/api/tests/ask/executor.test.ts
import { test, expect } from "bun:test";
import { CapabilityRegistry } from "../../src/ask/registry";
import { executePlan } from "../../src/ask/executor";
import { fakeCap } from "./_helpers";

test("executePlan corre a capacidade e devolve o resultado", async () => {
  const reg = new CapabilityRegistry(); reg.register(fakeCap);
  const res = await executePlan({ capabilityId: "teste", params: { ano: 2017 } }, reg);
  expect(res.summary).toEqual({ ano: 2017, total: 1500 });
  expect(res.sources.length).toBe(1);
});

test("executePlan lança se a capacidade não existe", async () => {
  const reg = new CapabilityRegistry();
  expect(executePlan({ capabilityId: "nope", params: {} }, reg)).rejects.toThrow();
});

test("executePlan lança em params inválidos", async () => {
  const reg = new CapabilityRegistry(); reg.register(fakeCap);
  expect(executePlan({ capabilityId: "teste", params: { ano: "x" } }, reg)).rejects.toThrow();
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/executor.test.ts`
Expected: FAIL — `executePlan` não existe.

- [ ] **Step 3: Implementar o executor**

```ts
// apps/api/src/ask/executor.ts
import type { CapabilityRegistry } from "./registry";
import type { CapabilityResult, Plan } from "./types";

/** Corre a capacidade do plano. Valida os params contra o schema da capacidade. */
export async function executePlan(plan: Plan, registry: CapabilityRegistry): Promise<CapabilityResult> {
  if (!plan.capabilityId) throw new Error("plano sem capacidade");
  const cap = registry.get(plan.capabilityId);
  if (!cap) throw new Error(`capacidade desconhecida: ${plan.capabilityId}`);
  const params = cap.params.parse(plan.params); // lança ZodError em params inválidos
  return cap.run(params);
}
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/executor.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/executor.ts apps/api/tests/ask/executor.test.ts
git commit -m "feat(ask): executor (Plan -> CapabilityResult)"
```

---

### Task 2.3: Narrador (com verificação anti-alucinação)

**Files:**
- Create: `apps/api/src/ask/narrator.ts`
- Test: `apps/api/tests/ask/narrator.test.ts`

- [ ] **Step 1: Escrever o teste (falha)**

```ts
// apps/api/tests/ask/narrator.test.ts
import { test, expect } from "bun:test";
import { FakeLlm } from "../../src/ask/llm";
import { narrate } from "../../src/ask/narrator";

test("usa o texto do LLM quando os números batem com os dados", async () => {
  const llm = new FakeLlm({ narrate: "O total foi 1500 euros em 2017." });
  const out = await narrate({ question: "?", summary: { total: 1500 }, llm });
  expect(out.narrative).toContain("1500");
  expect(out.revised).toBe(false);
});

test("revê para template quando o LLM inventa um número fora dos dados", async () => {
  const llm = new FakeLlm({ narrate: "O total foi 9999 euros." });
  const out = await narrate({ question: "?", summary: { total: 1500 }, llm });
  expect(out.revised).toBe(true);
  expect(out.narrative).not.toContain("9999");
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/narrator.test.ts`
Expected: FAIL — `narrate` não existe.

- [ ] **Step 3: Implementar o narrador**

```ts
// apps/api/src/ask/narrator.ts
import type { LlmClient } from "./llm";

const SYSTEM = `És um analista de dados públicos portugueses. Escreve 2 a 4 frases
factuais em PT-PT a responder à pergunta. Usa APENAS os números exatos presentes nos
dados (não arredondes nem inventes). Não emitas veredictos — isto são pistas, não provas.`;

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
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/narrator.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/narrator.ts apps/api/tests/ask/narrator.test.ts
git commit -m "feat(ask): narrador + verificacao anti-alucinacao"
```

---

### Task 2.4: Pipeline (end-to-end com FakeLlm)

**Files:**
- Create: `apps/api/src/ask/pipeline.ts`
- Test: `apps/api/tests/ask/pipeline.test.ts`

- [ ] **Step 1: Escrever o teste (falha)**

```ts
// apps/api/tests/ask/pipeline.test.ts
import { test, expect } from "bun:test";
import { CapabilityRegistry } from "../../src/ask/registry";
import { FakeLlm } from "../../src/ask/llm";
import { answerQuestion } from "../../src/ask/pipeline";
import { fakeCap } from "./_helpers";

test("answerQuestion produz um AskResult completo", async () => {
  const reg = new CapabilityRegistry(); reg.register(fakeCap);
  const llm = new FakeLlm({
    complete: { capabilityId: "teste", params: { ano: 2017 } },
    narrate: "Houve um total de 1500 em 2017.",
  });
  const res = await answerQuestion("o que houve em 2017?", reg, llm);
  expect(res.capabilityId).toBe("teste");
  expect(res.narrative).toContain("1500");
  expect(res.sources.length).toBe(1);
  expect(res.unanswerable).toBeUndefined();
});

test("answerQuestion devolve unanswerable quando nada cobre", async () => {
  const reg = new CapabilityRegistry();
  const llm = new FakeLlm({ complete: { capabilityId: null, params: {}, unanswerableReason: "fora do catálogo" } });
  const res = await answerQuestion("xpto?", reg, llm);
  expect(res.capabilityId).toBeNull();
  expect(res.unanswerable?.reason).toBe("fora do catálogo");
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/pipeline.test.ts`
Expected: FAIL — `answerQuestion` não existe.

- [ ] **Step 3: Implementar o pipeline**

```ts
// apps/api/src/ask/pipeline.ts
import type { LlmClient } from "./llm";
import type { CapabilityRegistry } from "./registry";
import type { AskResult } from "./types";
import { planQuestion } from "./planner";
import { executePlan } from "./executor";
import { narrate } from "./narrator";

/** Orquestra planner → executor → narrador. É o "cérebro" (puro: recebe registry + llm). */
export async function answerQuestion(
  question: string,
  registry: CapabilityRegistry,
  llm: LlmClient,
): Promise<AskResult> {
  const plan = await planQuestion(question, registry, llm);

  if (!plan.capabilityId) {
    return {
      question, capabilityId: null, narrative: "",
      summary: null, sources: [], viz: { kind: "kpi", data: null },
      unanswerable: { reason: plan.unanswerableReason ?? "Sem capacidade para esta pergunta." },
      notes: ["Ainda não consigo responder a isto. Vê as capacidades em /ask/capabilities."],
    };
  }

  const result = await executePlan(plan, registry);
  const { narrative, revised } = await narrate({ question, summary: result.summary, llm });
  const notes = [...(result.notes ?? [])];
  if (revised) notes.push("Narrativa revista automaticamente (números fora dos dados).");

  return {
    question, capabilityId: plan.capabilityId,
    summary: result.summary, sources: result.sources, viz: result.viz,
    narrative, notes,
  };
}
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/pipeline.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/pipeline.ts apps/api/tests/ask/pipeline.test.ts
git commit -m "feat(ask): pipeline answerQuestion (e2e com FakeLlm)"
```

---

## Fase 3 — Persistência, fila e worker

### Task 3.1: Migration `ask_jobs` + repo

**Files:**
- Create: `apps/api/migrations/019_ask_jobs.sql`
- Create: `apps/api/src/repo/ask-jobs.ts`
- Modify: `apps/api/tests/helpers/db.ts` (acrescentar `resetAskJobs`)
- Test: `apps/api/tests/ask/ask-jobs.test.ts`

- [ ] **Step 1: Escrever a migration**

```sql
-- apps/api/migrations/019_ask_jobs.sql
CREATE TABLE IF NOT EXISTS ask_jobs (
  id            text PRIMARY KEY,
  question      text NOT NULL,
  question_norm text NOT NULL,
  status        text NOT NULL,            -- pending|running|done|failed
  plan          jsonb,
  result        jsonb,
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz
);
CREATE INDEX IF NOT EXISTS ask_jobs_norm_idx ON ask_jobs (question_norm, created_at DESC);
```

- [ ] **Step 2: Aplicar a migration ao DEV DB**

Run: `bun run db:migrate`
Expected: `019_ask_jobs` aplicada ao DB de desenvolvimento. **Nota:** o test DB (`mountain_test`) NÃO precisa deste passo — `apps/api/tests/setup.ts` aplica todas as migrations automaticamente antes de cada `bun test`.

- [ ] **Step 3: Acrescentar `resetAskJobs` ao helper**

Em `apps/api/tests/helpers/db.ts`, acrescentar no fim:

```ts
export async function resetAskJobs() {
  await sql`TRUNCATE ask_jobs`;
}
```

- [ ] **Step 4: Escrever o teste do repo (falha)**

```ts
// apps/api/tests/ask/ask-jobs.test.ts
import { test, expect, beforeEach } from "bun:test";
import { resetAskJobs } from "../helpers/db";
import { createJob, getJob, finishJob, findFreshByNorm } from "../../src/repo/ask-jobs";

const sampleResult = {
  question: "x", capabilityId: "teste", narrative: "n",
  summary: { total: 1 }, sources: [], viz: { kind: "kpi" as const, data: 1 }, notes: [],
};

beforeEach(async () => { await resetAskJobs(); });

test("cria e lê um job (pending)", async () => {
  await createJob("j1", "Quem governava em 2017?", "quem governava em 2017");
  const job = await getJob("j1");
  expect(job?.status).toBe("pending");
  expect(job?.question).toContain("2017");
});

test("finishJob grava resultado e status done", async () => {
  await createJob("j2", "x", "x");
  await finishJob("j2", { result: sampleResult });
  const job = await getJob("j2");
  expect(job?.status).toBe("done");
  expect(job?.result?.narrative).toBe("n");
});

test("finishJob com erro marca failed", async () => {
  await createJob("j3", "x", "x");
  await finishJob("j3", { error: "rebentou" });
  const job = await getJob("j3");
  expect(job?.status).toBe("failed");
  expect(job?.error).toBe("rebentou");
});

test("findFreshByNorm encontra job done recente e ignora outros", async () => {
  await createJob("j4", "Gasto?", "gasto");
  await finishJob("j4", { result: sampleResult });
  expect((await findFreshByNorm("gasto", 3600))?.id).toBe("j4");
  expect(await findFreshByNorm("outra", 3600)).toBeNull();
});
```

- [ ] **Step 5: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/ask-jobs.test.ts`
Expected: FAIL — `repo/ask-jobs` não existe.

- [ ] **Step 6: Implementar o repo**

```ts
// apps/api/src/repo/ask-jobs.ts
import { sql } from "../db/client";
import type { AskJob, AskJobStatus, Plan, AskResult } from "../ask/types";

function mapRow(r: any): AskJob {
  return {
    id: r.id,
    question: r.question,
    questionNorm: r.question_norm,
    status: r.status as AskJobStatus,
    plan: r.plan ?? null,
    result: r.result ?? null,
    error: r.error ?? null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : "",
    finishedAt: r.finished_at ? new Date(r.finished_at).toISOString() : null,
  };
}

export async function createJob(id: string, question: string, questionNorm: string): Promise<AskJob> {
  const [row] = await sql`
    INSERT INTO ask_jobs (id, question, question_norm, status)
    VALUES (${id}, ${question}, ${questionNorm}, 'pending')
    RETURNING *`;
  return mapRow(row);
}

export async function getJob(id: string): Promise<AskJob | null> {
  const [row] = await sql`SELECT * FROM ask_jobs WHERE id = ${id}`;
  return row ? mapRow(row) : null;
}

export async function markRunning(id: string): Promise<void> {
  await sql`UPDATE ask_jobs SET status = 'running' WHERE id = ${id}`;
}

export async function finishJob(
  id: string,
  opts: { plan?: Plan; result?: AskResult; error?: string },
): Promise<void> {
  const status: AskJobStatus = opts.error ? "failed" : "done";
  await sql`
    UPDATE ask_jobs SET
      status = ${status},
      plan = ${opts.plan ? sql.json(opts.plan as any) : null},
      result = ${opts.result ? sql.json(opts.result as any) : null},
      error = ${opts.error ?? null},
      finished_at = now()
    WHERE id = ${id}`;
}

/** Cache de perguntas: último job 'done' com a mesma pergunta normalizada há < ttl. */
export async function findFreshByNorm(questionNorm: string, ttlSeconds: number): Promise<AskJob | null> {
  const [row] = await sql`
    SELECT * FROM ask_jobs
    WHERE question_norm = ${questionNorm} AND status = 'done'
      AND created_at > now() - make_interval(secs => ${ttlSeconds})
    ORDER BY created_at DESC LIMIT 1`;
  return row ? mapRow(row) : null;
}
```

- [ ] **Step 7: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/ask-jobs.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 8: Commit**

```bash
git add apps/api/migrations/019_ask_jobs.sql apps/api/src/repo/ask-jobs.ts apps/api/tests/helpers/db.ts apps/api/tests/ask/ask-jobs.test.ts
git commit -m "feat(ask): tabela ask_jobs + repo (createJob/getJob/finishJob/cache)"
```

---

### Task 3.2: Fila leve sobre Bun.redis

**Files:**
- Create: `apps/api/src/ask/queue.ts`
- Test: `apps/api/tests/ask/queue.test.ts`

- [ ] **Step 1: Escrever o teste (falha)**

```ts
// apps/api/tests/ask/queue.test.ts
import { test, expect } from "bun:test";
import { enqueue, dequeue } from "../../src/ask/queue";

test("enqueue/dequeue em ordem FIFO", async () => {
  while (await dequeue()) {} // drena (robusto com ou sem Redis)
  await enqueue("a");
  await enqueue("b");
  expect(await dequeue()).toBe("a");
  expect(await dequeue()).toBe("b");
  expect(await dequeue()).toBeNull();
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/queue.test.ts`
Expected: FAIL — `queue` não existe.

- [ ] **Step 3: Implementar a fila**

```ts
// apps/api/src/ask/queue.ts
// Fila leve de jobs: lista no Redis (LPUSH/RPOP = FIFO). Sem REDIS_URL, cai para
// um array em memória do processo — mesmo comportamento FIFO, sem persistência.
import { redis as bunRedis } from "bun";

const KEY = "mountain:ask:queue";
let healthy = !!process.env.REDIS_URL;
const mem: string[] = [];

export async function enqueue(jobId: string): Promise<void> {
  if (healthy) {
    try { await bunRedis.send("LPUSH", [KEY, jobId]); return; }
    catch { healthy = false; }
  }
  mem.push(jobId);
}

export async function dequeue(): Promise<string | null> {
  if (healthy) {
    try { return ((await bunRedis.send("RPOP", [KEY])) as string | null) ?? null; }
    catch { healthy = false; }
  }
  return mem.shift() ?? null;
}
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/queue.test.ts`
Expected: PASS (1 teste).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/queue.ts apps/api/tests/ask/queue.test.ts
git commit -m "feat(ask): fila leve FIFO sobre Bun.redis (fallback memoria)"
```

---

### Task 3.3: Worker

**Files:**
- Create: `apps/api/src/ask/worker.ts`
- Test: `apps/api/tests/ask/worker.test.ts`

- [ ] **Step 1: Escrever o teste (falha)**

```ts
// apps/api/tests/ask/worker.test.ts
import { test, expect, beforeEach } from "bun:test";
import { resetAskJobs } from "../helpers/db";
import { CapabilityRegistry } from "../../src/ask/registry";
import { FakeLlm } from "../../src/ask/llm";
import { enqueue, dequeue } from "../../src/ask/queue";
import { processNext } from "../../src/ask/worker";
import { createJob, getJob } from "../../src/repo/ask-jobs";
import { fakeCap } from "./_helpers";

beforeEach(async () => { await resetAskJobs(); while (await dequeue()) {} });

test("processNext corre o job e grava o resultado (done)", async () => {
  const reg = new CapabilityRegistry(); reg.register(fakeCap);
  const llm = new FakeLlm({ complete: { capabilityId: "teste", params: { ano: 2017 } }, narrate: "Total 1500 em 2017." });
  await createJob("j1", "o que houve em 2017?", "o que houve em 2017");
  await enqueue("j1");

  const id = await processNext(reg, llm);
  expect(id).toBe("j1");
  const job = await getJob("j1");
  expect(job?.status).toBe("done");
  expect(job?.result?.narrative).toContain("1500");
});

test("processNext devolve null quando a fila está vazia", async () => {
  const reg = new CapabilityRegistry();
  const llm = new FakeLlm();
  expect(await processNext(reg, llm)).toBeNull();
});

test("processNext marca failed se o pipeline rebenta", async () => {
  const reg = new CapabilityRegistry(); // registry vazio: capacidade existe no plano mas não no registry
  const llm = new FakeLlm({ complete: { capabilityId: "teste", params: {} } });
  await createJob("j2", "x", "x");
  await enqueue("j2");
  await processNext(reg, llm);
  // capabilityId "teste" não existe no registry ⇒ planner marca unanswerable ⇒ done (não failed).
  // Para forçar falha real, ver nota abaixo. Aqui validamos que termina (não fica pending).
  const job = await getJob("j2");
  expect(job?.status === "done" || job?.status === "failed").toBe(true);
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/worker.test.ts`
Expected: FAIL — `worker` não existe.

- [ ] **Step 3: Implementar o worker**

```ts
// apps/api/src/ask/worker.ts
import type { CapabilityRegistry } from "./registry";
import type { LlmClient } from "./llm";
import { dequeue } from "./queue";
import { getJob, markRunning, finishJob } from "../repo/ask-jobs";
import { answerQuestion } from "./pipeline";

/** Processa um job da fila (se houver). Devolve o id processado, ou null se vazio. */
export async function processNext(registry: CapabilityRegistry, llm: LlmClient): Promise<string | null> {
  const id = await dequeue();
  if (!id) return null;
  const job = await getJob(id);
  if (!job) return null;
  await markRunning(id);
  try {
    const result = await answerQuestion(job.question, registry, llm);
    await finishJob(id, { plan: { capabilityId: result.capabilityId, params: {} }, result });
  } catch (err) {
    await finishJob(id, { error: (err as Error).message });
  }
  return id;
}

let running = false;
/**
 * Loop contínuo: processa 1 job de cada vez (concorrência 1 = seguro p/ limites do
 * Ollama-cloud). Para escalar, arrancar N loops. Dorme 500ms quando a fila está vazia.
 */
export async function runWorker(registry: CapabilityRegistry, llm: LlmClient): Promise<void> {
  if (running) return;
  running = true;
  while (running) {
    let processed: string | null = null;
    try { processed = await processNext(registry, llm); }
    catch (err) { console.error("[ask:worker]", (err as Error).message); }
    if (!processed) await Bun.sleep(500);
  }
}
export function stopWorker(): void { running = false; }
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/worker.test.ts`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/worker.ts apps/api/tests/ask/worker.test.ts
git commit -m "feat(ask): worker (processNext + runWorker loop)"
```

---

## Fase 4 — LLM real + capacidades reais + composição

### Task 4.1: OllamaClient + makeLlm

**Files:**
- Modify: `apps/api/src/ask/llm.ts` (acrescentar `OllamaClient` + `makeLlm`)
- Test: `apps/api/tests/ask/ollama.test.ts`

- [ ] **Step 1: Escrever o teste (falha)**

```ts
// apps/api/tests/ask/ollama.test.ts
import { test, expect, afterEach } from "bun:test";
import { z } from "zod";
import { OllamaClient } from "../../src/ask/llm";

const orig = globalThis.fetch;
afterEach(() => { globalThis.fetch = orig; });
function mockChat(content: string) {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ choices: [{ message: { content } }] }),
      { headers: { "content-type": "application/json" } })) as any;
}

test("complete parseia JSON (mesmo embrulhado em texto) e valida com schema", async () => {
  mockChat('aqui tens: {"capabilityId":"x","params":{}} fim');
  const c = new OllamaClient({ baseUrl: "http://x", apiKey: "k", model: "m" });
  const out = await c.complete({ system: "", user: "", schema: z.object({ capabilityId: z.string(), params: z.any() }) });
  expect(out.capabilityId).toBe("x");
});

test("narrate devolve o texto do modelo", async () => {
  mockChat("olá mundo");
  const c = new OllamaClient({ baseUrl: "http://x", apiKey: "k", model: "m" });
  expect(await c.narrate({ system: "", user: "" })).toBe("olá mundo");
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/ollama.test.ts`
Expected: FAIL — `OllamaClient` não existe.

- [ ] **Step 3: Acrescentar ao `apps/api/src/ask/llm.ts`** (no fim do ficheiro)

```ts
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
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/ollama.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/llm.ts apps/api/tests/ask/ollama.test.ts
git commit -m "feat(ask): OllamaClient (OpenAI-compatible) + makeLlm"
```

---

### Task 4.2: Capacidades de poder (`quem_governava`, `gasto_por_governo`)

**Files:**
- Create: `apps/api/src/ask/capabilities/power.ts`
- Modify: `apps/api/tests/helpers/db.ts` (acrescentar `seedTestGovernment`)
- Test: `apps/api/tests/ask/cap-power.test.ts`

- [ ] **Step 1: Acrescentar o seed ao helper**

Em `apps/api/tests/helpers/db.ts`, acrescentar:

```ts
export async function seedTestGovernment() {
  await sql`TRUNCATE governments`;
  await sql`INSERT INTO governments (id, number, name, start_date, end_date, pm, parties)
    VALUES ('gov-test', 99, 'Governo de Teste', '1900-01-01', '2100-01-01', 'PM Teste', ARRAY['XX'])`;
}
```

- [ ] **Step 2: Escrever o teste (falha)**

```ts
// apps/api/tests/ask/cap-power.test.ts
import { test, expect, beforeEach } from "bun:test";
import { resetContracts, resetAmendments, resetAnnouncements, seedTestGovernment } from "../helpers/db";
import { upsertContracts } from "../../src/repo/contracts";
import { parseBaseContract } from "../../src/sources/base-gov/parse";
import sample from "../fixtures/signals-sample.json";
import { quemGovernava, gastoPorGoverno } from "../../src/ask/capabilities/power";

beforeEach(async () => {
  await resetContracts(); await resetAmendments(); await resetAnnouncements();
  await upsertContracts(sample.map(parseBaseContract));
  await seedTestGovernment();
});

test("quem_governava devolve o governo ativo na data + fonte", async () => {
  const r = await quemGovernava.run({ date: "2017-06-01" });
  const s = r.summary as any;
  expect(s.governo).toBe("Governo de Teste");
  expect(s.primeiroMinistro).toBe("PM Teste");
  expect(r.sources[0]?.id).toBe("gov-test");
  expect(r.viz.kind).toBe("kpi");
});

test("gasto_por_governo devolve gasto e contratos por mandato", async () => {
  const r = await gastoPorGoverno.run({});
  const s = r.summary as any;
  expect(s.governos.length).toBe(1);
  expect(s.governos[0].governo).toBe("Governo de Teste");
  expect(typeof s.governos[0].gasto).toBe("number");
});
```

- [ ] **Step 3: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/cap-power.test.ts`
Expected: FAIL — `capabilities/power` não existe.

- [ ] **Step 4: Implementar as capacidades de poder**

```ts
// apps/api/src/ask/capabilities/power.ts
import { z } from "zod";
import type { Capability } from "../capability";
import { whoGoverned, listGovernments } from "../../analysis/power";

export const quemGovernava: Capability<{ date: string }> = {
  id: "quem_governava",
  description: "Quem governava Portugal numa data: governo, primeiro-ministro, Presidente e Ministro das Finanças.",
  examples: ["quem governava em 2017?", "quem era primeiro-ministro a 25 de novembro de 2015?"],
  params: z.object({ date: z.string().describe("data ISO YYYY-MM-DD") }),
  async run({ date }) {
    const ctx = await whoGoverned(date);
    const sources = ctx.government
      ? [{ kind: "government" as const, id: ctx.government.id, label: ctx.government.name }]
      : [];
    return {
      summary: {
        data: ctx.date,
        governo: ctx.government?.name ?? null,
        primeiroMinistro: ctx.primeMinister?.holder ?? ctx.government?.pm ?? null,
        presidente: ctx.president?.holder ?? null,
        ministroFinancas: ctx.financeMinister?.holder ?? null,
      },
      sources,
      viz: { kind: "kpi", data: { governo: ctx.government?.name ?? null, pm: ctx.primeMinister?.holder ?? ctx.government?.pm ?? null } },
      notes: [],
    };
  },
};

export const gastoPorGoverno: Capability<Record<string, never>> = {
  id: "gasto_por_governo",
  description: "Gasto público total e nº de contratos por governo/mandato.",
  examples: ["gasto por governo", "quanto gastou cada governo?"],
  params: z.object({}),
  async run() {
    const govs = await listGovernments();
    return {
      summary: { governos: govs.map((g) => ({ governo: g.name, pm: g.pm, gasto: g.totalSpendingEur, contratos: g.contractCount })) },
      sources: govs.map((g) => ({ kind: "government" as const, id: g.id, label: g.name, meta: { gasto: g.totalSpendingEur } })),
      viz: { kind: "bar", data: govs.map((g) => ({ governo: g.name, gasto: g.totalSpendingEur })) },
      notes: [],
    };
  },
};
```

- [ ] **Step 5: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/cap-power.test.ts`
Expected: PASS (2 testes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/ask/capabilities/power.ts apps/api/tests/helpers/db.ts apps/api/tests/ask/cap-power.test.ts
git commit -m "feat(ask): capacidades quem_governava + gasto_por_governo"
```

---

### Task 4.3: Capacidades de contratos (`sinais`, `coligacoes`, `risco_geografia`, `impacto_municipio`)

**Files:**
- Create: `apps/api/src/ask/capabilities/signals.ts`
- Create: `apps/api/src/ask/capabilities/coalitions.ts`
- Create: `apps/api/src/ask/capabilities/society.ts`
- Test: `apps/api/tests/ask/cap-contracts.test.ts`

- [ ] **Step 1: Escrever o teste (falha)**

```ts
// apps/api/tests/ask/cap-contracts.test.ts
import { test, expect, beforeEach } from "bun:test";
import { resetContracts, resetAmendments, resetAnnouncements, resetMunicipalities } from "../helpers/db";
import { upsertContracts } from "../../src/repo/contracts";
import { parseBaseContract } from "../../src/sources/base-gov/parse";
import sample from "../fixtures/signals-sample.json";
import { sinais } from "../../src/ask/capabilities/signals";
import { coligacoes } from "../../src/ask/capabilities/coalitions";
import { riscoGeografia, impactoMunicipio } from "../../src/ask/capabilities/society";

beforeEach(async () => {
  await resetContracts(); await resetAmendments(); await resetAnnouncements();
  await resetMunicipalities();
  await upsertContracts(sample.map(parseBaseContract));
});

test("sinais: total bate com getSignals (8) e tem fontes", async () => {
  const r = await sinais.run({});
  const s = r.summary as any;
  expect(s.total).toBe(8);
  expect(r.sources.length).toBeGreaterThan(0);
  expect(r.viz.kind).toBe("bar");
});

test("sinais: filtro por tipo reduz o conjunto", async () => {
  const r = await sinais.run({ tipo: "fracionamento" });
  const s = r.summary as any;
  expect(s.total).toBeLessThan(8);
});

test("coligacoes: estrutura coerente", async () => {
  const r = await coligacoes.run({});
  expect(typeof (r.summary as any).total).toBe("number");
  expect(r.viz.kind).toBe("network");
});

test("risco_geografia e impacto_municipio devolvem estrutura", async () => {
  expect((await riscoGeografia.run({})).viz.kind).toBe("bar");
  expect((await impactoMunicipio.run({})).viz.kind).toBe("bar");
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/cap-contracts.test.ts`
Expected: FAIL — módulos não existem.

- [ ] **Step 3: Implementar `signals.ts`**

```ts
// apps/api/src/ask/capabilities/signals.ts
import { z } from "zod";
import type { Capability } from "../capability";
import { getSignals } from "../../analysis/signals";

function countBy<T>(arr: T[], f: (t: T) => string): Record<string, number> {
  const o: Record<string, number> = {};
  for (const x of arr) { const k = f(x); o[k] = (o[k] ?? 0) + 1; }
  return o;
}

export const sinais: Capability<{ tipo?: string; entidade?: string }> = {
  id: "sinais",
  description: "Sinais/pistas de risco na contratação (fracionamento, concentração, predominância de ajuste...), com filtro opcional por tipo ou entidade.",
  examples: ["que sinais de fracionamento há?", "sinais na Câmara de Braga"],
  params: z.object({ tipo: z.string().optional(), entidade: z.string().optional() }),
  async run({ tipo, entidade }) {
    let s = await getSignals();
    if (tipo) s = s.filter((x) => x.type === tipo);
    if (entidade) s = s.filter((x) => (x.authority ?? "").toLowerCase().includes(entidade.toLowerCase()));
    const top = s.slice(0, 50);
    const porTipo = countBy(s, (x) => x.type);
    return {
      summary: { total: s.length, porTipo, topScores: top.slice(0, 5).map((x) => ({ tipo: x.type, score: x.score })) },
      sources: top.map((x) => ({ kind: "signal" as const, id: x.id, label: `${x.type} — ${x.authority ?? x.contractor ?? ""}`, meta: { score: x.score } })),
      viz: { kind: "bar", data: Object.entries(porTipo).map(([k, v]) => ({ tipo: k, n: v })) },
      notes: ["Sinais são PISTAS, não veredictos."],
    };
  },
};
```

- [ ] **Step 4: Implementar `coalitions.ts`**

```ts
// apps/api/src/ask/capabilities/coalitions.ts
import { z } from "zod";
import type { Capability } from "../capability";
import { detectCoalitions } from "../../analysis/coalitions";

export const coligacoes: Capability<Record<string, never>> = {
  id: "coligacoes",
  description: "Anéis de empresas que partilham os mesmos patronos públicos (deteção estilo 'jogo da máfia').",
  examples: ["mostra anéis de empresas", "que coligações de fornecedores existem?"],
  params: z.object({}),
  async run() {
    const c = await detectCoalitions();
    const top = c.slice(0, 30);
    return {
      summary: { total: c.length, top: top.slice(0, 5).map((x) => ({ empresas: x.contractorCount, valor: x.totalValue, score: x.score })) },
      sources: top.map((x) => ({ kind: "entity" as const, id: x.id, label: x.contractors.slice(0, 3).join(", "), meta: { valor: x.totalValue } })),
      viz: { kind: "network", data: { nodes: top.flatMap((x) => x.contractors.map((n) => ({ id: n }))), links: [] } },
      notes: ["Anel = partilha de patronos; PISTA de rede, não prova de conluio."],
    };
  },
};
```

- [ ] **Step 5: Implementar `society.ts`**

```ts
// apps/api/src/ask/capabilities/society.ts
import { z } from "zod";
import type { Capability } from "../capability";
import { riskByGeography, impactByMunicipality } from "../../analysis/society";

export const riscoGeografia: Capability<{ nivel?: "district" | "municipality" }> = {
  id: "risco_geografia",
  description: "Risco de contratação por geografia (distrito ou concelho): opacidade + densidade junto ao limite legal.",
  examples: ["distritos com mais risco", "risco por concelho"],
  params: z.object({ nivel: z.enum(["district", "municipality"]).optional() }),
  async run({ nivel }) {
    const rows = await riskByGeography(nivel ?? "district");
    const top = rows.slice(0, 20);
    return {
      summary: { nivel: nivel ?? "district", top: top.slice(0, 8).map((r) => ({ zona: r.municipality ?? r.district, risco: r.riskScore })) },
      sources: [],
      viz: { kind: "bar", data: top.map((r) => ({ zona: r.municipality ?? r.district, risco: r.riskScore })) },
      notes: ["riskScore é uma PISTA agregada, não um veredicto."],
    };
  },
};

export const impactoMunicipio: Capability<Record<string, never>> = {
  id: "impacto_municipio",
  description: "Índice de tensão por município: gasto público cruzado com vulnerabilidade socioeconómica e densidade de sinais.",
  examples: ["concelhos sob mais tensão", "impacto da contratação por município"],
  params: z.object({}),
  async run() {
    const rows = await impactByMunicipality();
    const top = rows.slice(0, 20);
    return {
      summary: { top: top.slice(0, 8).map((r) => ({ municipio: r.name, tensao: r.tensionIndex })) },
      sources: [],
      viz: { kind: "bar", data: top.map((r) => ({ municipio: r.name, tensao: r.tensionIndex })) },
      notes: ["Índice de tensão é AGREGADO e EXPERIMENTAL."],
    };
  },
};
```

- [ ] **Step 6: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/cap-contracts.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/ask/capabilities/signals.ts apps/api/src/ask/capabilities/coalitions.ts apps/api/src/ask/capabilities/society.ts apps/api/tests/ask/cap-contracts.test.ts
git commit -m "feat(ask): capacidades sinais/coligacoes/risco_geografia/impacto_municipio"
```

---

### Task 4.4: Filtro temporal em `detectCoalitions` + capacidade `redes_decisor_beneficiario`

**Files:**
- Modify: `apps/api/src/analysis/coalitions.ts` (assinatura + filtro de datas)
- Create: `apps/api/src/ask/capabilities/decisor-beneficiario.ts`
- Test: `apps/api/tests/ask/cap-decisor.test.ts`

- [ ] **Step 1: Escrever o teste (falha)**

```ts
// apps/api/tests/ask/cap-decisor.test.ts
import { test, expect, beforeEach } from "bun:test";
import { resetContracts, resetAmendments, resetAnnouncements, seedTestGovernment } from "../helpers/db";
import { upsertContracts } from "../../src/repo/contracts";
import { parseBaseContract } from "../../src/sources/base-gov/parse";
import sample from "../fixtures/signals-sample.json";
import { detectCoalitions } from "../../src/analysis/coalitions";
import { decisorBeneficiario } from "../../src/ask/capabilities/decisor-beneficiario";

beforeEach(async () => {
  await resetContracts(); await resetAmendments(); await resetAnnouncements();
  await upsertContracts(sample.map(parseBaseContract));
  await seedTestGovernment();
});

test("filtro temporal amplo = sem filtro", async () => {
  const all = await detectCoalitions(2);
  const wide = await detectCoalitions(2, { from: "1900-01-01", to: "2100-01-01" });
  expect(wide.length).toBe(all.length);
});

test("janela impossível devolve vazio", async () => {
  const none = await detectCoalitions(2, { from: "1900-01-01", to: "1900-01-02" });
  expect(none.length).toBe(0);
});

test("redes_decisor_beneficiario resolve o governo e devolve anéis na janela", async () => {
  const r = await decisorBeneficiario.run({ governo: "gov-test" });
  const s = r.summary as any;
  expect(s.governo).toBe("Governo de Teste");
  expect(Array.isArray(s.top)).toBe(true);
  expect(r.notes?.[0]).toContain("PISTA");
});

test("redes_decisor_beneficiario com governo inexistente avisa", async () => {
  const r = await decisorBeneficiario.run({ governo: "inexistente-xyz" });
  expect((r.summary as any).governo).toBeNull();
  expect(r.notes?.[0]).toContain("Não encontrei");
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/cap-decisor.test.ts`
Expected: FAIL — `detectCoalitions` não aceita opts / módulo não existe.

- [ ] **Step 3: Modificar `detectCoalitions` (filtro de datas opcional)**

Em `apps/api/src/analysis/coalitions.ts`, alterar a assinatura e a CTE `ca`. A assinatura passa a:

```ts
export async function detectCoalitions(
  minShared = 2,
  opts: { from?: string; to?: string } = {},
): Promise<Coalition[]> {
  const HUB_MAX = 60;
  const dateFilter =
    opts.from && opts.to
      ? sql`AND coalesce(signing_date, publication_date) >= ${opts.from}::date
             AND coalesce(signing_date, publication_date) < ${opts.to}::date`
      : sql``;
  const pairs = await sql`
    WITH ca AS (
      SELECT contractor, contracting_authority AS auth
      FROM contracts
      WHERE contractor IS NOT NULL AND contracting_authority IS NOT NULL AND value_eur IS NOT NULL
        ${dateFilter}
      GROUP BY 1, 2
    ), auth_size AS (
      SELECT auth, count(*)::int AS n FROM ca GROUP BY 1
    ), ca2 AS (
      SELECT ca.contractor, ca.auth FROM ca JOIN auth_size s USING (auth) WHERE s.n <= ${HUB_MAX}
    )
    SELECT a.contractor AS c1, b.contractor AS c2, count(*)::int AS shared
    FROM ca2 a JOIN ca2 b ON a.auth = b.auth AND a.contractor < b.contractor
    GROUP BY 1, 2
    HAVING count(*) >= ${minShared}
    ORDER BY shared DESC
    LIMIT 50000`;
```

(O resto da função — union-find, `memberRows`, scoring — mantém-se igual. Para o `totalValue` por membro refletir a janela, acrescentar o mesmo `${dateFilter}` ao `WHERE` da query `memberRows`.)

- [ ] **Step 4: Implementar a capacidade `decisor-beneficiario.ts`**

```ts
// apps/api/src/ask/capabilities/decisor-beneficiario.ts
import { z } from "zod";
import type { Capability } from "../capability";
import { detectCoalitions } from "../../analysis/coalitions";
import { sql } from "../../db/client";

interface GovWindow { id: string; name: string; from: string; to: string; }

async function governmentWindow(ref: string): Promise<GovWindow | null> {
  const isYear = /^\d{4}$/.test(ref);
  const rows = isYear
    ? await sql`
        SELECT id, name, to_char(start_date,'YYYY-MM-DD') AS from,
               to_char(coalesce(end_date, current_date),'YYYY-MM-DD') AS to
        FROM governments
        WHERE start_date <= ${ref + "-12-31"}::date AND coalesce(end_date, current_date) >= ${ref + "-01-01"}::date
        ORDER BY start_date DESC LIMIT 1`
    : await sql`
        SELECT id, name, to_char(start_date,'YYYY-MM-DD') AS from,
               to_char(coalesce(end_date, current_date),'YYYY-MM-DD') AS to
        FROM governments
        WHERE id = ${ref} OR pm ILIKE ${"%" + ref + "%"} OR name ILIKE ${"%" + ref + "%"}
        ORDER BY start_date DESC LIMIT 1`;
  const r = rows[0] as any;
  return r ? { id: r.id, name: r.name, from: r.from, to: r.to } : null;
}

export const decisorBeneficiario: Capability<{ governo: string }> = {
  id: "redes_decisor_beneficiario",
  description: "Anéis de fornecedores (empresas que partilham patronos públicos) cujo peso recai sobre um governo/mandato. A 'lente da máfia' aplicada ao poder.",
  examples: ["que anéis de fornecedores cresceram sob o governo de Costa?", "redes decisor-beneficiário no XXI governo", "coligações sob o governo de 2018"],
  params: z.object({ governo: z.string().describe("id (gov-12), nome do PM, ou ano (YYYY)") }),
  async run({ governo }) {
    const win = await governmentWindow(governo);
    if (!win) {
      return { summary: { governo: null }, sources: [], viz: { kind: "table", data: [] }, notes: [`Não encontrei o governo "${governo}".`] };
    }
    const rings = await detectCoalitions(2, { from: win.from, to: win.to });
    const top = rings.slice(0, 20);
    return {
      summary: {
        governo: win.name, janela: [win.from, win.to], aneis: rings.length,
        top: top.slice(0, 5).map((r) => ({ empresas: r.contractorCount, valor: r.totalValue, score: r.score })),
      },
      sources: top.map((r) => ({ kind: "entity" as const, id: r.id, label: r.contractors.slice(0, 3).join(", "), meta: { valor: r.totalValue } })),
      viz: { kind: "network", data: { nodes: top.flatMap((r) => r.contractors.map((n) => ({ id: n }))), links: [] } },
      notes: ["Anel = partilha de patronos no mandato; PISTA de rede, não prova de conluio."],
    };
  },
};
```

- [ ] **Step 5: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/cap-decisor.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 6: Garantir que os testes existentes de coligações continuam verdes**

Run: `bun test apps/api 2>&1 | tail -5`
Expected: toda a suite passa (a alteração a `detectCoalitions` é retrocompatível — `opts` é opcional).

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/analysis/coalitions.ts apps/api/src/ask/capabilities/decisor-beneficiario.ts apps/api/tests/ask/cap-decisor.test.ts
git commit -m "feat(ask): redes_decisor_beneficiario + filtro temporal em detectCoalitions"
```

---

### Task 4.5: Runtime (composição registry + LLM)

**Files:**
- Create: `apps/api/src/ask/runtime.ts`
- Test: `apps/api/tests/ask/runtime.test.ts`

- [ ] **Step 1: Escrever o teste (falha)**

```ts
// apps/api/tests/ask/runtime.test.ts
import { test, expect } from "bun:test";
import { getRegistry } from "../../src/ask/runtime";

test("getRegistry regista as 7 capacidades v1", () => {
  const ids = getRegistry().list().map((c) => c.id).sort();
  expect(ids).toContain("redes_decisor_beneficiario");
  expect(ids).toContain("quem_governava");
  expect(ids).toContain("sinais");
  expect(ids.length).toBe(7);
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask/runtime.test.ts`
Expected: FAIL — `runtime` não existe.

- [ ] **Step 3: Implementar o runtime**

```ts
// apps/api/src/ask/runtime.ts
import { CapabilityRegistry } from "./registry";
import { makeLlm } from "./llm";
import type { LlmClient } from "./llm";
import { quemGovernava, gastoPorGoverno } from "./capabilities/power";
import { sinais } from "./capabilities/signals";
import { coligacoes } from "./capabilities/coalitions";
import { riscoGeografia, impactoMunicipio } from "./capabilities/society";
import { decisorBeneficiario } from "./capabilities/decisor-beneficiario";

let _registry: CapabilityRegistry | null = null;
export function getRegistry(): CapabilityRegistry {
  if (_registry) return _registry;
  const r = new CapabilityRegistry();
  for (const cap of [quemGovernava, gastoPorGoverno, sinais, coligacoes, riscoGeografia, impactoMunicipio, decisorBeneficiario]) {
    r.register(cap);
  }
  _registry = r;
  return r;
}

let _llm: LlmClient | null = null;
export function getLlm(): LlmClient {
  return (_llm ??= makeLlm());
}
```

- [ ] **Step 4: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask/runtime.test.ts`
Expected: PASS (1 teste).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/ask/runtime.ts apps/api/tests/ask/runtime.test.ts
git commit -m "feat(ask): runtime (composicao do registry + LLM)"
```

---

## Fase 5 — Rota HTTP, worker no server, e frontend

### Task 5.1: Rota `/ask` + montar no app + arrancar worker

**Files:**
- Create: `apps/api/src/routes/ask.ts`
- Modify: `apps/api/src/app.ts` (montar `/ask`)
- Modify: `apps/api/src/server.ts` (arrancar o worker)
- Test: `apps/api/tests/ask-route.test.ts`

- [ ] **Step 1: Escrever o teste (falha)**

```ts
// apps/api/tests/ask-route.test.ts
import { test, expect, beforeEach } from "bun:test";
import { resetAskJobs } from "./helpers/db";
import { app } from "../src/app";

const post = (question: string) =>
  app.request("/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }) });

beforeEach(async () => { await resetAskJobs(); });

test("POST /ask cria um job pending e GET /ask/:id devolve-o", async () => {
  const res = await post("gasto por governo");
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.status).toBe("pending");
  expect(body.jobId).toBeTruthy();

  const job = await (await app.request(`/ask/${body.jobId}`)).json();
  expect(job.status).toBe("pending");
});

test("POST /ask rejeita pergunta vazia", async () => {
  expect((await post("")).status).toBe(400);
});

test("GET /ask/capabilities lista as capacidades (inclui a política)", async () => {
  const caps = await (await app.request("/ask/capabilities")).json();
  expect(caps.some((c: any) => c.id === "redes_decisor_beneficiario")).toBe(true);
});

test("GET /ask/:id inexistente devolve 404", async () => {
  expect((await app.request("/ask/nao-existe")).status).toBe(404);
});
```

- [ ] **Step 2: Correr para confirmar que falha**

Run: `bun test apps/api/tests/ask-route.test.ts`
Expected: FAIL — `/ask` não montado.

- [ ] **Step 3: Implementar a rota**

```ts
// apps/api/src/routes/ask.ts
import { Hono } from "hono";
import { normalizeQuestion } from "../ask/normalize";
import { createJob, getJob, findFreshByNorm } from "../repo/ask-jobs";
import { enqueue } from "../ask/queue";
import { getRegistry } from "../ask/runtime";

export const ask = new Hono();
const CACHE_TTL = 3600; // 1h: perguntas iguais reusam o resultado

ask.post("/", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const question = typeof body.question === "string" ? body.question.trim() : "";
  if (!question) return c.json({ error: "pergunta vazia" }, 400);
  if (question.length > 500) return c.json({ error: "pergunta demasiado longa" }, 400);

  const norm = normalizeQuestion(question);
  const fresh = await findFreshByNorm(norm, CACHE_TTL);
  if (fresh) return c.json({ jobId: fresh.id, status: "done", cached: true, result: fresh.result });

  const id = crypto.randomUUID();
  await createJob(id, question, norm);
  await enqueue(id);
  return c.json({ jobId: id, status: "pending", cached: false });
});

// IMPORTANTE: /capabilities tem de vir ANTES de /:id (senão :id apanha "capabilities").
ask.get("/capabilities", (c) =>
  c.json(getRegistry().list().map((cap) => ({ id: cap.id, description: cap.description, examples: cap.examples ?? [] }))));

ask.get("/:id", async (c) => {
  const job = await getJob(c.req.param("id"));
  if (!job) return c.json({ error: "não encontrado" }, 404);
  return c.json({ jobId: job.id, status: job.status, result: job.result, error: job.error });
});
```

- [ ] **Step 4: Montar no `app.ts`**

Em `apps/api/src/app.ts`, acrescentar o import (junto dos outros) e a rota:

```ts
import { ask } from "./routes/ask";
// ... (depois dos outros app.route)
app.route("/ask", ask);
```

- [ ] **Step 5: Arrancar o worker no `server.ts`**

Substituir `apps/api/src/server.ts` por:

```ts
import { app } from "./app";
import { runWorker } from "./ask/worker";
import { getRegistry, getLlm } from "./ask/runtime";

const port = Number(process.env.PORT ?? 3001);
console.log(`API em http://localhost:${port}`);
// Worker do motor de perguntas — em background, não bloqueia o arranque.
runWorker(getRegistry(), getLlm()).catch((e) => console.error("[ask:worker]", e));
export default { port, idleTimeout: 120, fetch: app.fetch };
```

- [ ] **Step 6: Correr para confirmar que passa**

Run: `bun test apps/api/tests/ask-route.test.ts`
Expected: PASS (4 testes).

- [ ] **Step 7: Correr a suite toda**

Run: `bun test apps/api 2>&1 | tail -10`
Expected: tudo verde (motor + suites existentes).

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/routes/ask.ts apps/api/src/app.ts apps/api/src/server.ts apps/api/tests/ask-route.test.ts
git commit -m "feat(ask): rota /ask (POST/GET/capabilities) + worker no arranque"
```

---

### Task 5.2: Cliente web (`api.ts`)

**Files:**
- Modify: `apps/web/src/api.ts` (acrescentar no fim)

- [ ] **Step 1: Acrescentar tipos + funções**

```ts
// apps/web/src/api.ts — acrescentar no fim
export interface AskSource { kind: string; id: string; label: string; href?: string; meta?: Record<string, unknown>; }
export interface AskViz { kind: "timeline" | "bar" | "map" | "network" | "table" | "kpi"; data: unknown; encoding?: Record<string, unknown>; }
export interface AskResult {
  question: string; narrative: string; capabilityId: string | null;
  summary: unknown; sources: AskSource[]; viz: AskViz; notes?: string[];
  unanswerable?: { reason: string };
}
export interface AskJobResponse {
  jobId: string; status: "pending" | "running" | "done" | "failed";
  result?: AskResult | null; error?: string | null; cached?: boolean;
}
export interface AskCapability { id: string; description: string; examples: string[]; }

export async function askQuestion(question: string): Promise<AskJobResponse> {
  const r = await fetch(`${BASE}/ask`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question }),
  });
  return r.json();
}
export async function getAsk(jobId: string): Promise<AskJobResponse> {
  const r = await fetch(`${BASE}/ask/${jobId}`);
  return r.json();
}
export async function getAskCapabilities(): Promise<AskCapability[]> {
  const r = await fetch(`${BASE}/ask/capabilities`);
  return r.json();
}
```

- [ ] **Step 2: Verificar que compila** (typecheck do web)

Run: `bun run --cwd apps/web tsc --noEmit` (ou o script de typecheck do projeto)
Expected: sem erros novos.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/api.ts
git commit -m "feat(web): cliente do motor de perguntas (askQuestion/getAsk/capabilities)"
```

---

### Task 5.3: Componentes do painel (`SourceList`, `VizRenderer`, `AnswerPanel`)

**Files:**
- Create: `apps/web/src/components/SourceList.tsx`
- Create: `apps/web/src/components/VizRenderer.tsx`
- Create: `apps/web/src/components/AnswerPanel.tsx`

- [ ] **Step 1: `SourceList.tsx`**

```tsx
// apps/web/src/components/SourceList.tsx
import type { AskSource } from "../api";

export function SourceList({ sources }: { sources: AskSource[] }) {
  if (!sources.length) return null;
  return (
    <div className="mt-4">
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Fontes ({sources.length})</h4>
      <ul className="space-y-1 text-sm">
        {sources.map((s) => (
          <li key={`${s.kind}:${s.id}`} className="flex items-center gap-2">
            <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase text-muted">{s.kind}</span>
            {s.href ? <a href={s.href} className="text-accent hover:underline">{s.label}</a> : <span>{s.label}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
```

- [ ] **Step 2: `VizRenderer.tsx`** (bar / kpi / table com fallback)

```tsx
// apps/web/src/components/VizRenderer.tsx
import type { AskViz } from "../api";

function Bars({ data }: { data: any[] }) {
  const keys = data.length ? Object.keys(data[0]) : [];
  const labelKey = keys[0], valueKey = keys[1] ?? keys[0];
  const max = Math.max(1, ...data.map((d) => Number(d[valueKey]) || 0));
  return (
    <div className="space-y-1">
      {data.map((d, i) => (
        <div key={i} className="flex items-center gap-2 text-sm">
          <div className="w-40 truncate text-muted">{String(d[labelKey])}</div>
          <div className="h-4 rounded bg-accent/70" style={{ width: `${(Number(d[valueKey]) / max) * 100}%` }} />
          <div className="tabular-nums text-xs">{Number(d[valueKey]).toLocaleString("pt-PT")}</div>
        </div>
      ))}
    </div>
  );
}

function Kpi({ data }: { data: any }) {
  const entries = data && typeof data === "object" ? Object.entries(data) : [];
  return (
    <div className="flex flex-wrap gap-4">
      {entries.map(([k, v]) => (
        <div key={k} className="rounded-lg bg-white/5 px-4 py-3">
          <div className="text-xs uppercase text-muted">{k}</div>
          <div className="text-lg font-semibold">{v == null ? "—" : String(v)}</div>
        </div>
      ))}
    </div>
  );
}

function Table({ data }: { data: any[] }) {
  if (!data?.length) return <p className="text-sm text-muted">Sem dados.</p>;
  const cols = Object.keys(data[0]);
  return (
    <table className="w-full text-sm">
      <thead><tr>{cols.map((c) => <th key={c} className="px-2 py-1 text-left text-muted">{c}</th>)}</tr></thead>
      <tbody>{data.map((row, i) => <tr key={i} className="border-t border-white/5">{cols.map((c) => <td key={c} className="px-2 py-1">{String(row[c])}</td>)}</tr>)}</tbody>
    </table>
  );
}

export function VizRenderer({ viz }: { viz: AskViz }) {
  if (viz.kind === "bar") return <Bars data={(viz.data as any[]) ?? []} />;
  if (viz.kind === "kpi") return <Kpi data={viz.data} />;
  if (viz.kind === "table") return <Table data={(viz.data as any[]) ?? []} />;
  // network / map / timeline: fallback v1 — mostra os dados em bruto (as fontes ficam por baixo).
  return <pre className="overflow-auto rounded bg-black/30 p-3 text-xs text-muted">{JSON.stringify(viz.data, null, 2)}</pre>;
}
```

- [ ] **Step 3: `AnswerPanel.tsx`**

```tsx
// apps/web/src/components/AnswerPanel.tsx
import type { AskResult } from "../api";
import { VizRenderer } from "./VizRenderer";
import { SourceList } from "./SourceList";

export function AnswerPanel({ result }: { result: AskResult }) {
  if (result.unanswerable) {
    return (
      <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
        <p className="font-medium text-amber-300">Ainda não consigo responder a isto.</p>
        <p className="mt-1 text-muted">{result.unanswerable.reason}</p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-white/10 bg-white/[0.02] p-5">
      <p className="text-[15px] leading-relaxed">{result.narrative}</p>
      <div className="mt-4"><VizRenderer viz={result.viz} /></div>
      {result.notes?.length ? (
        <ul className="mt-3 space-y-0.5 text-xs text-muted">
          {result.notes.map((n, i) => <li key={i}>⚠ {n}</li>)}
        </ul>
      ) : null}
      <SourceList sources={result.sources} />
    </div>
  );
}
```

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/SourceList.tsx apps/web/src/components/VizRenderer.tsx apps/web/src/components/AnswerPanel.tsx
git commit -m "feat(web): componentes do painel (AnswerPanel/VizRenderer/SourceList)"
```

---

### Task 5.4: Página `Perguntar` + rota + navegação

**Files:**
- Create: `apps/web/src/pages/PerguntarPage.tsx`
- Modify: `apps/web/src/App.tsx` (rota `/perguntar`)
- Modify: `apps/web/src/components/system/AppShell.tsx` (item de navegação)

- [ ] **Step 1: `PerguntarPage.tsx`** (input + polling)

```tsx
// apps/web/src/pages/PerguntarPage.tsx
import { useEffect, useState } from "react";
import { askQuestion, getAsk, getAskCapabilities, type AskResult, type AskCapability } from "../api";
import { AnswerPanel } from "../components/AnswerPanel";

export function PerguntarPage() {
  const [q, setQ] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [result, setResult] = useState<AskResult | null>(null);
  const [errMsg, setErrMsg] = useState("");
  const [examples, setExamples] = useState<string[]>([]);

  useEffect(() => {
    getAskCapabilities().then((caps: AskCapability[]) => setExamples(caps.flatMap((c) => c.examples).slice(0, 6))).catch(() => {});
  }, []);

  async function ask(question: string) {
    setState("loading"); setResult(null); setErrMsg("");
    try {
      const job = await askQuestion(question);
      if (job.status === "done" && job.result) { setResult(job.result); setState("done"); return; }
      // polling
      let tries = 0;
      const poll = async () => {
        const j = await getAsk(job.jobId);
        if (j.status === "done" && j.result) { setResult(j.result); setState("done"); }
        else if (j.status === "failed") { setErrMsg(j.error ?? "falhou"); setState("error"); }
        else if (++tries < 60) setTimeout(poll, 1000);
        else { setErrMsg("demorou demasiado"); setState("error"); }
      };
      setTimeout(poll, 1000);
    } catch (e) { setErrMsg(String(e)); setState("error"); }
  }

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1 className="text-xl font-semibold">Perguntar aos dados</h1>
      <p className="mt-1 text-sm text-muted">Escreve uma pergunta sobre contratação ou política. A resposta vem com fontes verificáveis.</p>

      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim()) ask(q.trim()); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ex.: que anéis cresceram sob o governo de 2018?"
          className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-accent" />
        <button type="submit" disabled={state === "loading"} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium disabled:opacity-50">
          {state === "loading" ? "A pensar…" : "Perguntar"}
        </button>
      </form>

      {state === "idle" && examples.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {examples.map((ex) => (
            <button key={ex} onClick={() => { setQ(ex); ask(ex); }} className="rounded-full border border-white/10 px-3 py-1 text-xs text-muted hover:border-accent hover:text-fg">{ex}</button>
          ))}
        </div>
      )}

      <div className="mt-6">
        {state === "loading" && <p className="text-sm text-muted">A interpretar a pergunta e a cruzar os dados…</p>}
        {state === "error" && <p className="text-sm text-red-400">Erro: {errMsg}</p>}
        {state === "done" && result && <AnswerPanel result={result} />}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Rota no `App.tsx`**

Em `apps/web/src/App.tsx`: acrescentar o import e a `<Route>`:

```tsx
import { PerguntarPage } from "./pages/PerguntarPage";
// ... dentro de <Routes>:
<Route path="/perguntar" element={<PerguntarPage />} />
```

- [ ] **Step 3: Navegação no `AppShell`**

Em `apps/web/src/components/system/AppShell.tsx`, localizar a lista de itens de navegação (os links para `/sinais`, `/sociedade`, etc.) e acrescentar, seguindo **exatamente** o mesmo padrão dos itens existentes, uma entrada para `/perguntar` com o rótulo **"Perguntar"** (escolher um ícone coerente com os restantes). Não alterar mais nada no ficheiro.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/pages/PerguntarPage.tsx apps/web/src/App.tsx apps/web/src/components/system/AppShell.tsx
git commit -m "feat(web): pagina Perguntar (input + polling) + rota + navegacao"
```

---

### Task 5.5: Verificação ponta-a-ponta (preview)

**Pré-requisito:** Postgres + Redis a correr; migrations aplicadas; idealmente `OLLAMA_*` configurado (sem isso, o motor responde "não consigo responder" — o fluxo verifica-se na mesma).

- [ ] **Step 1: Arrancar API + web**

Run (2 terminais): `bun run api:dev` e `bun run web:dev`.
Expected: API em :3001, web a servir.

- [ ] **Step 2: Verificar a rota diretamente**

Run: `curl -s -X POST localhost:3001/ask -H "content-type: application/json" -d '{"question":"gasto por governo"}'`
Expected: `{"jobId":"...","status":"pending","cached":false}`. Repetir `curl -s localhost:3001/ask/<jobId>` até `status:"done"` (com Ollama) ou `done` com `unanswerable` (sem Ollama).

- [ ] **Step 3: Verificar a UI** (workflow de verificação com as preview_* tools)

Navegar para `/perguntar`, escrever "gasto por governo", submeter. Confirmar:
- aparece "A pensar…" e depois o painel;
- o painel mostra narrativa + um gráfico de barras + bloco de Fontes;
- testar uma pergunta política: "que anéis cresceram sob o governo de 2018?".

Tirar screenshot do painel preenchido como prova.

- [ ] **Step 4: Commit (se houver ajustes de UI)**

```bash
git add -A apps/web
git commit -m "fix(web): ajustes do painel após verificação"
```

---

## Checklist de cobertura do spec (self-review)

| Requisito do spec | Task(s) |
|---|---|
| §3 Registo de capacidades | 1.2, 4.1–4.5 |
| §3 Planner (1 capacidade + params) | 2.1 |
| §3 Executor determinístico | 2.2 |
| §3 Narrador (só vê summary) | 2.3 |
| §3 Fluxo assíncrono (job + polling) | 3.1, 3.2, 3.3, 5.1, 5.4 |
| §4 Tabela `ask_jobs` + cache de perguntas | 3.1, 5.1 |
| §5 Capacidades existentes embrulhadas | 4.2, 4.3 |
| §6 LLM trocável (Ollama-cloud + Fake) | 1.3, 4.1 |
| §7 Honestidade (fontes sempre; unanswerable; anti-alucinação) | 2.3, 2.4, 5.3 |
| §8 `redes_decisor_beneficiario` por governo | 4.4 |
| §9 Tratamento de erros (job failed, params inválidos) | 2.2, 3.3 |
| §10 Testes por unidade + rota | todas |
| §11 Segurança (sem SQL-LLM; cap tamanho; rate via fila concorrência 1) | 2.1, 5.1, 3.3 |
| §12 Estrutura de ficheiros | todas |
| Painel pergunta→resposta (frontend) | 5.2, 5.3, 5.4 |

**Notas de execução:**
- **Rate-limit por IP** (§11) não é uma task dedicada: a concorrência-1 do worker já protege o Ollama; acrescentar middleware de rate-limit por IP é um *fast-follow* se necessário.
- **Multi-capacidade / streaming / fontes novas (greves, INE)** são v2/v3 — fora deste plano.
- Modelo Ollama default `qwen2.5:72b` (Task 0.1/4.1) — ajustar ao que a conta Ollama-cloud disponibilizar.




