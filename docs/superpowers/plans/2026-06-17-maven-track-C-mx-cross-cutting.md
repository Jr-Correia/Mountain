# Maven Track C — MX Cross-cutting (Web + API leve)

> **Wave 1–4** · **1 agente** · Paralelo com Track A/G desde Wave 1  
> **Pré-req:** Nenhum (C1); C2 precisa Track 0; C3/C4 precisam gate B opcional  
> **Skill:** superpowers:subagent-driven-development

**Goal:** ⌘K completo, SearchBar integrado, VizRenderer map/network, STRATEGIES sync.

---

## Ownership

**Permitido:**
- `apps/web/src/components/system/command-actions.ts`
- `apps/web/src/components/system/CommandPalette.tsx`
- `apps/web/src/components/SearchBar.tsx` (wire or delete)
- `apps/web/src/components/VizRenderer.tsx`
- `apps/api/src/analysis/strategies.ts`
- `apps/api/tests/signals*.test.ts` (se necessário)

**Proibido:** `maven/**`, `SalaPage.tsx`, `ObjectInspector.tsx`, `ontology/**`

---

## Task C1 — Command palette (Wave 1, paralelo Track 0)

- [ ] **Step 1:** Expandir `DEFAULT_ACTIONS` em `command-actions.ts`:
  - Sala `/sala`
  - Sinais `/sinais` (**fix:** não `/`)
  - Leads `/leads`
  - Bancada `/bancada`
  - Lentes `/lentes`
  - Descobertas `/descobertas`
  - Relacionar `/relacionar`
  - Perguntar `/perguntar`
  - Pastas `/pastas` (placeholder até Track E)
  - Objetos: entidade, contrato, municipio (já parcial)

- [ ] **Step 2:** Keywords em PT para search no palette

- [ ] **Step 3:** Commit `feat(maven): track-C1 command palette complete`

---

## Task C2 — Global search no ⌘K (Wave 2)

**Pré-req:** Track 0 types (optional)

- [ ] **Step 1:** Modo dual no `CommandPalette`:
  - Empty query → navigation actions (C1)
  - Query ≥2 chars → debounced `globalSearch(q)` (300ms)

- [ ] **Step 2:** Render groups: Entidades, Contratos, Municípios (top 5 each, no cross-rank)

- [ ] **Step 3:** Subtitle desambiguador (NIF, authority)

- [ ] **Step 4:** Enter → navigate `/entidades/:nif` or `/objeto/:type/:id`

- [ ] **Step 5:** Delete `SearchBar.tsx` OR re-export as thin wrapper — **prefer delete if unused**

- [ ] **Step 6:** Commit `feat(maven): track-C2 global search in command palette`

---

## Task C3 — VizRenderer (Wave 3)

- [ ] **Step 1:** `VizRenderer` case `network`:
  - Parse `viz.data` as mini graph
  - Render `<NetworkGraph data={...} />` height 240px, limit nodes 80

- [ ] **Step 2:** case `map`:
  - District or muni aggregate → `<MunicipioMap />` or simplified HBar fallback

- [ ] **Step 3:** Fallback JSON `<pre>` only for unknown kinds

- [ ] **Step 4:** Manual verify via `/perguntar` if any capability returns map/network

- [ ] **Step 5:** Commit `feat(maven): track-C3 viz renderer map/network`

---

## Task C4 — STRATEGIES catalog (Wave 1, API only)

- [ ] **Step 1:** Read `signals-extra.ts` detector names/types

- [ ] **Step 2:** Add 7 entries to `STRATEGIES` in `strategies.ts` with descriptions PT

- [ ] **Step 3:** Test `GET /signals/strategies` count = 17 (or document actual)

- [ ] **Step 4:** Commit `feat(maven): track-C4 sync strategies catalog`

---

## Gate Track C

```bash
# Ctrl+K → "bancada" finds action
# Ctrl+K → "500697256" finds entity if exists
bun test apps/api/tests/signals-route.test.ts  # if touched
```

**Independente** dos gates A/B — merge quando C1+C4 done; C2/C3 quando conveniente.
