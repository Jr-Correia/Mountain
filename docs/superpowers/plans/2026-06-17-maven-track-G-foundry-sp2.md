# Maven Track G — Foundry SP2 (Enriquecimento paralelo)

> **Wave 1–6** · **1 agente dedicado** · Paralelo a todo o Maven  
> **Pré-req:** Foundry SP1 ✅  
> **Spec:** [2026-06-11-mountain-foundry-arquitetura.md](../specs/2026-06-11-mountain-foundry-arquitetura.md) §9 SP2  
> **Skill:** superpowers:subagent-driven-development

**Goal:** ObjectTypes Evento, Eleito, Sanção-empresas, Indicador + links derivados/prováveis — enriquece inspector da Sala.

**Não bloqueia** Track B M1 (SP1 basta para tracer bullet).

---

## Ownership exclusivo

- `apps/api/src/ontology/objects/{evento,eleito,sancao,indicador}.ts`
- `apps/api/src/ontology/links.ts` (additions only)
- `apps/api/src/ontology/validate.ts` (if needed)
- `apps/api/tests/ontology-*` (new tests)
- `apps/web/src/pages/ObjetosPage.tsx` (ontology labels only)
- `docs/data-catalog.md` (SP2 section)

**Proibido:** `maven/**`, `SalaPage.tsx`, `ask/**`

---

## Task G1 — ObjectTypes (Wave 2–3)

- [ ] **Step 1:** `evento` → table `events`, pk `id`, coverage note 27% municipality
- [ ] **Step 2:** `eleito` → `elected_officials`, grão = mandato (D3 spec)
- [ ] **Step 3:** `sancao-empresa` → fatia corporate `sanctions_pep` (not persons)
- [ ] **Step 4:** `indicador` → `indicators` metadata; `aggregate-only` flag — NO paginate `indicator_values`
- [ ] **Step 5:** Boot validator marks empty links `experimental`

---

## Task G2 — LinkTypes (Wave 3–4)

- [ ] **Step 1:** Entidade↔Sanção — PROVÁVEL via `mv_lead_sanction` + `lead_verdicts`
- [ ] **Step 2:** Eleito→Município — DERIVADO lower() match crosswalk
- [ ] **Step 3:** Evento→Município — DERIVADO geocod, coverage visible
- [ ] **Step 4:** Município→Indicador — via `region_code_dim` (NOT direct geocod=region_code)
- [ ] **Step 5:** Resolvers use bind params + countStrategy precomputed/MV

---

## Task G3 — Web + tests (Wave 4–5)

- [ ] **Step 1:** ⌘K shortcuts for new types
- [ ] **Step 2:** `ObjetoPage` PROVÁVEL sections show lead judge data when link = sancao
- [ ] **Step 3:** Integration test: `GET /objects/evento?limit=5`
- [ ] **Step 4:** Parity test ego-graph vs ontology (prep for SP4)

- [ ] **Step 5:** Commit `feat(foundry): track-G SP2 object types + links`

---

## Gate Track G

```bash
bun test apps/api/tests/ontology-validate.test.ts
bun test apps/api/tests/objects-routes.test.ts
curl http://localhost:3001/ontology | jq '.types[].id'
# expect: entidade, contrato, municipio, evento, eleito, sancao-empresa, indicador
```

**Merge independente** — Sala picks up new types automatically via ObjectInspector.

---

## Blockers externos

| Blocker | Mitigation |
|---------|------------|
| `company_officers` = 0 rows | Skip Pessoa links; Eleito only |
| `mv_lead_sanction` 6 leads | Link state `experimental` in UI |
