# Maven Track 0 — Contrato Partilhado (Wave 0)

> **REQUIRED:** Um único agente. **Bloqueia** todos os outros tracks até merge.  
> **Skill:** superpowers:executing-plans  
> **Spec:** [2026-06-17-mountain-maven-arquitetura.md](../specs/2026-06-17-mountain-maven-arquitetura.md) §4.2–4.3

**Goal:** Congelar tipos, IDs, scoring breakdown e versão de contrato usados por API (Track A) e Web (Track B) em paralelo.

**Scope permitido:**
- `apps/api/src/maven/types.ts` (criar)
- `apps/api/src/maven/contract-version.ts` (criar)
- `apps/api/src/maven/index.ts` (criar — re-exports)
- `apps/web/src/types/maven.ts` (criar — espelho manual)
- `docs/superpowers/plans/2026-06-17-maven-track-0-contrato.md` (este ficheiro — marcar checkboxes)

**Proibido:** implementação de lógica (score, queue, UI), rotas, migrations.

---

## Task 0-1: contract-version

**Files:** Create `apps/api/src/maven/contract-version.ts`

- [x] **Step 1:** Exportar constante:
```ts
/** Bump quando QueueItem ou scoring breakdown mudar — tracks B/D leem isto. */
export const MAVEN_CONTRACT_VERSION = "1.0.0";
```

- [x] **Step 2:** Commit `feat(maven): track-0 contract version stub`

---

## Task 0-2: Tipos API (fonte de verdade)

**Files:** Create `apps/api/src/maven/types.ts`

- [x] **Step 1:** Implementar exactamente:

```ts
import type { Source } from "../ask/types";
import type { Signal } from "../analysis/signals";
import type { Lead } from "../analysis/leads";

export type QueueItemKind = "signal" | "lead" | "discovery";
export type QueueSeverity = "alto" | "medio" | "baixo";
export type ConfidenceKind = "exato" | "derivado" | "provavel";

export interface QueueScoreBreakdown {
  base: number;
  severity: number;
  exposure: number;
  recency: number;
  confidence: number;
  kind: number;
}

export interface DiscoveryRowLite {
  id: string;
  xKey: string;
  yKey: string;
  xLabel: string;
  yLabel: string;
  rDiff: number;
  qValue: number;
  n: number;
}

export interface QueueItem {
  id: string;
  kind: QueueItemKind;
  score: number;
  scoreBreakdown: QueueScoreBreakdown;
  severity: QueueSeverity;
  title: string;
  summary: string;
  entityNif?: string;
  entityId?: string;
  authority?: string;
  contractor?: string;
  geocod?: string;
  foundryType?: string;
  foundryId?: string;
  confidenceKind?: ConfidenceKind;
  verdict?: string | null;
  sources: Source[];
  occurredAt?: string | null;
  payloadKind: string;
}

export interface QueueListResponse {
  items: QueueItem[];
  meta: {
    total: number;
    truncated: boolean;
    refreshedAt: string;
    contractVersion: string;
  };
  nextCursor?: string;
}

export interface QueueSummary {
  total: number;
  byKind: Record<QueueItemKind, number>;
  bySeverity: Record<QueueSeverity, number>;
  topScore: number;
  refreshedAt: string;
}

export interface QueueGeoBucket {
  geocod: string;
  label: string;
  count: number;
  totalScore: number;
}

/** Prefixos de ID — obrigatórios para getQueueItem */
export const QUEUE_ID_PREFIX = {
  signal: "signal:",
  lead: "lead:",
  discovery: "discovery:",
} as const;
```

- [x] **Step 2:** Create `apps/api/src/maven/index.ts`:
```ts
export * from "./types";
export { MAVEN_CONTRACT_VERSION } from "./contract-version";
```

- [x] **Step 3:** Commit `feat(maven): track-0 QueueItem contract types`

---

## Task 0-3: Espelho Web

**Files:** Create `apps/web/src/types/maven.ts`

- [x] **Step 1:** Copiar interfaces públicas (sem imports de API internals):
  - `QueueItemKind`, `QueueSeverity`, `ConfidenceKind`
  - `QueueScoreBreakdown`, `QueueItem`, `QueueListResponse`, `QueueSummary`, `QueueGeoBucket`
  - Importar `Source` de `./types` existente (ou duplicar mínimo)

- [x] **Step 2:** Em `apps/web/src/types.ts` adicionar:
```ts
export * from "./types/maven";
```

- [x] **Step 3:** Commit `feat(maven): track-0 web type mirror`

---

## Task 0-4: Verificação handoff

- [x] **Step 1:** `bun build` ou `bun test apps/api/tests/ontology-registry.test.ts` — API arranca sem maven routes (ok)
- [x] **Step 2:** Documentar no final deste ficheiro: `HANDOFF: contract v1.0.0 ready`

---

## Handoff checklist (coordenador)

- [ ] Track 0 merged
- [x] `MAVEN_CONTRACT_VERSION = "1.0.0"`
- [ ] Lançar Wave 1: **A1 + C1 + G1** em paralelo

---

**HANDOFF: contract v1.0.0 ready**
