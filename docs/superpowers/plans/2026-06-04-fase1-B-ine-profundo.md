# Fase 1 · Plano B — INE profundo (preservar dimensões + expandir cobertura)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development / executing-plans. Steps use `- [ ]`.

**Goal:** Extrair o máximo do INE: preservar TODAS as dimensões de cada observação (hoje são colapsadas) e expandir a lista curada de indicadores municipais (finanças autárquicas, emprego público, social).

**Architecture:** Migração adiciona `dims jsonb` a `indicator_values`. O domínio `IndicatorValue` ganha `dims`. `mapIneIndicator` passa a recolher todos os pares `dim_N`/`dim_N_t` para `dims` (mantendo `category` = dimensão mais granular, p/ compatibilidade e PK). `upsertIndicatorValues` persiste `dims`. A lista `INE_INDICATORS` é expandida com códigos `varcd` validados ao vivo contra a API.

**Tech Stack:** Bun + TS, PostgreSQL (postgres.js), `bun:test`, API INE `pindica.jsp`.

---

### Task B1: Migração `dims jsonb`

**Files:** Create `apps/api/migrations/022_indicator_dims.sql`

- [ ] **Step 1: Escrever a migração**
```sql
-- Preserva TODAS as dimensões de cada observação INE (antes só se guardava a mais
-- granular em category). Princípio: extração máxima — nada de dimensões perdidas.
ALTER TABLE indicator_values ADD COLUMN IF NOT EXISTS dims jsonb;
```
- [ ] **Step 2:** Run `bun run db:migrate` → espera `applied 022_indicator_dims.sql`.
- [ ] **Step 3:** Commit `feat(db): indicator_values.dims jsonb para preservar dimensões`.

---

### Task B2: Domínio + upsert persistem `dims`

**Files:** Modify `apps/api/src/domain/indicator.ts`, `apps/api/src/repo/indicators.ts`, Test `apps/api/tests/indicators-dims.test.ts`

- [ ] **Step 1:** Em `domain/indicator.ts`, acrescentar a `IndicatorValue`:
```ts
  dims?: Record<string, string> | null;  // todas as dimensões da observação (cód+texto)
```
- [ ] **Step 2: Teste a falhar** `apps/api/tests/indicators-dims.test.ts`:
```ts
import { test, expect, beforeEach } from "bun:test";
import { sql } from "../src/db/client";
import { upsertIndicator, upsertIndicatorValues } from "../src/repo/indicators";

beforeEach(async () => {
  await sql`TRUNCATE indicators CASCADE`;
});

test("upsertIndicatorValues persiste dims jsonb", async () => {
  await upsertIndicator({
    id: "ine:TEST", source: "INE", code: "TEST", name: "Teste",
    theme: "teste", unit: "N.º", geoLevel: "município", periodicity: "anual",
    sourceUrl: null, lastPeriod: "2022",
  });
  await upsertIndicatorValues([{
    indicatorId: "ine:TEST", regionCode: "1111603", region: "Melgaço",
    period: "2022", periodYear: 2022, category: "Furto", value: 1.2,
    dims: { dim_3_t: "Furto", dim_2_t: "Crimes contra o património" },
  }]);
  const [row] = await sql`SELECT dims FROM indicator_values WHERE indicator_id = 'ine:TEST'`;
  expect(row.dims).toEqual({ dim_3_t: "Furto", dim_2_t: "Crimes contra o património" });
});
```
- [ ] **Step 3:** Run `bun test apps/api/tests/indicators-dims.test.ts` → FAIL (coluna não escrita).
- [ ] **Step 4:** Em `repo/indicators.ts`, dentro de `upsertIndicatorValues`, acrescentar `dims` ao objeto mapeado e ao `ON CONFLICT ... DO UPDATE`:
  - no `.map`: `dims: r.dims != null ? sql.json(r.dims as any) : null,`
  - no DO UPDATE: acrescentar `, dims = EXCLUDED.dims`
- [ ] **Step 5:** Run o teste → PASS.
- [ ] **Step 6:** Commit `feat(indicators): persistir dims em upsertIndicatorValues`.

---

### Task B3: `mapIneIndicator` recolhe todas as dimensões

**Files:** Modify `apps/api/src/sources/ine/connector.ts`, Modify `apps/api/tests/ine-connector.test.ts`

- [ ] **Step 1: Teste a falhar** — acrescentar ao `ine-connector.test.ts` um caso que afirma que `values[0].dims` contém todos os pares `dim_*`/`dim_*_t` presentes no ponto:
```ts
it("dims preserva todos os pares dim_N / dim_N_t do ponto", () => {
  const v = values.find((r) => r.regionCode === "1111603" && r.period === "2021")!;
  expect(v.dims).toMatchObject({ dim_3: "28211_2840", dim_3_t: "Furto" });
});
```
- [ ] **Step 2:** Run `bun test apps/api/tests/ine-connector.test.ts` → FAIL.
- [ ] **Step 3:** Em `mapIneIndicator`, ao construir cada value, recolher para `dims` todas as chaves do ponto `p` que começam por `dim` (ex. `dim_1`,`dim_1_t`,`dim_2`,`dim_2_t`,`dim_3`,`dim_3_t`). Manter `category` como está (dim mais granular). Definir `dims` no objeto `values.push({...})`.
- [ ] **Step 4:** Run o teste → PASS (e os restantes do ficheiro mantêm-se).
- [ ] **Step 5:** Commit `feat(ine): mapIneIndicator preserva todas as dimensões em dims`.

---

### Task B4: Expandir `INE_INDICATORS` (curadoria validada AO VIVO)

**Files:** Modify `apps/api/src/sources/ine/connector.ts`, Test `apps/api/tests/ine-catalog.test.ts`

> ⚠️ NÃO inventar códigos. Cada `varcd` adicionado TEM de ser validado contra a API ao vivo.

- [ ] **Step 1: Descobrir candidatos.** Para as 3 famílias — (a) **finanças autárquicas** (receitas/despesas correntes e de capital, despesas com pessoal, transferências, investimento, dívida, impostos locais IMI/IMT/derrama), (b) **emprego público / pessoal das autarquias**, (c) **social** (beneficiários de prestações, RSI, desemprego) — encontrar códigos `varcd` reais. Métodos: navegar `https://www.ine.pt` Base de Dados (vista "Códigos"), metadados em `http://smi.ine.pt/`, e WebSearch por "INE varcd <indicador> município".
- [ ] **Step 2: Validar cada candidato ao vivo.** Para cada `varcd`:
  `GET https://www.ine.pt/ine/json_indicador/pindica.jsp?op=2&varcd={varcd}&lang=PT` com header `User-Agent: Mozilla/5.0`. Aceitar SÓ se: HTTP 200 + array não-vazio + `json[0].Dados` com pontos + pelo menos um `geocod` de nível município/NUTS. Registar designação (`IndicadorDsg`), unidade e tema.
- [ ] **Step 3:** Adicionar os validados ao array `INE_INDICATORS` com `{ varcd, theme, unit }` corretos (temas em PT minúsculas, coerentes com os existentes: "finanças públicas", "trabalho", "proteção social"…). Comentar cada um com a designação, como no estilo atual. Qualidade > quantidade: só entra o que validou.
- [ ] **Step 4: Teste estrutural** `apps/api/tests/ine-catalog.test.ts`:
```ts
import { describe, expect, it } from "bun:test";
import { INE_INDICATORS } from "../src/sources/ine/connector";

describe("INE_INDICATORS", () => {
  it("não tem varcd duplicados", () => {
    const codes = INE_INDICATORS.map((e) => e.varcd);
    expect(new Set(codes).size).toBe(codes.length);
  });
  it("todos têm theme e unit não vazios", () => {
    expect(INE_INDICATORS.every((e) => e.theme.trim() && e.unit.trim())).toBe(true);
  });
  it("cobre mais indicadores do que a baseline (>25)", () => {
    expect(INE_INDICATORS.length).toBeGreaterThan(25);
  });
});
```
- [ ] **Step 5:** Run `bun test apps/api/tests/ine-catalog.test.ts` → PASS. Run `bun test apps/api` → suite verde.
- [ ] **Step 6:** Commit `feat(ine): expandir cobertura municipal (finanças/emprego/social) validada ao vivo`.

---

### Task B5: Atualizar catálogo de dados

**Files:** Modify `docs/data-catalog.md`

- [ ] **Step 1:** Em `indicator_values` documentar a coluna nova `dims jsonb` (todas as dimensões da observação). Na secção do INE, atualizar a nota de limitação (já não colapsa dimensões). Acrescentar nº aproximado de indicadores INE cobertos. Changelog (secção 7) datado 2026-06-04: "dims jsonb + expansão INE (finanças/emprego/social)".
- [ ] **Step 2:** Commit `docs(catalog): dims + expansão INE`.

---

## Self-Review
- Spec §6.1 (expandir INE + preservar dimensões): B1+B2+B3 (dims) ✔, B4 (expansão validada) ✔.
- Princípio §3 (extração máxima): dims preserva tudo; B4 só adiciona dados reais ✔.
- Placeholders: nenhum (B4 é curadoria validada ao vivo, com critério de aceitação explícito).
- Consistência: `dims?: Record<string,string>|null` no domínio (B2) usado no mapper (B3) e persistido no upsert (B2); `sql.json` segue padrão de `indicators.ts`.
