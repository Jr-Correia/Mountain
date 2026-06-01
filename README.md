# Mountain

Plataforma de análise de dados públicos & anti-corrupção (Portugal). Cruza
dados públicos para encontrar **pistas** (não veredictos) de possível corrupção
envolvendo empresas, entidades públicas e titulares de cargos públicos.

- Desenho geral: [`docs/superpowers/specs/2026-06-01-plataforma-anticorrupcao-design.md`](docs/superpowers/specs/2026-06-01-plataforma-anticorrupcao-design.md)
- Plano da Fase 0: [`docs/superpowers/plans/2026-06-01-fase-0-fundacao.md`](docs/superpowers/plans/2026-06-01-fase-0-fundacao.md)

## Stack

- **Espinha:** Bun + TypeScript (ingestão, API, web) — `apps/api`, `apps/web`
- **BD:** PostgreSQL (Docker)
- **API:** Hono · **Web:** React + Vite + Recharts
- Python entra só mais tarde (módulos de ML/análise das fases seguintes).

## Pré-requisitos

- [Bun](https://bun.sh) ≥ 1.3
- Docker Desktop (para o PostgreSQL)

## Setup (Fase 0)

```bash
bun install

# 1. Subir o Postgres (mapeado para a porta 5433 do host para evitar conflito
#    com um Postgres local na 5432 — ver .env)
docker compose up -d

# 2. Criar o .env (uma vez)
echo "DATABASE_URL=postgres://mountain:mountain@localhost:5433/mountain" > .env

# 3. Aplicar migrações
bun run apps/api/src/db/migrate.ts

# 4. Ingerir dados de exemplo (ou um export real do BASE.gov.pt em apps/api/data/)
cp apps/api/tests/fixtures/base-sample.json apps/api/data/base-export.json
bun run apps/api/src/ingest.ts apps/api/data/base-export.json
```

## Correr

```bash
# Terminal 1 — API (http://localhost:3001)
bun run apps/api/src/server.ts

# Terminal 2 — Web (http://localhost:5173)
bun run --cwd apps/web dev
```

## Testes

```bash
bun test apps/api          # parse, source, repo, routes, ingest (precisa do Postgres a correr)
cd apps/web && bun test    # componentes (happy-dom)
```

## Critério de sucesso da Fase 0

No site, filtrar: Procedimento = **Ajuste Direto**, Adjudicante = **Município de
Exemplo**, Valor mínimo = **50000**, datas **2024-01-01** a **2024-12-31**.
→ Deve devolver **exatamente 1** resultado ("Manutenção de jardins", 75 000 €).

Equivalente via API:

```bash
curl "http://localhost:3001/contracts?procedure=Ajuste+Direto&authority=Munic%C3%ADpio+de+Exemplo&minValue=50000&dateFrom=2024-01-01&dateTo=2024-12-31"
```

## Por confirmar (Fase 0, Task 4)

Os nomes dos campos em `apps/api/src/sources/base-gov/raw.ts` são uma hipótese.
Falta descarregar um export real do BASE.gov.pt / dados.gov.pt e ajustar
`raw.ts`/`parse.ts` aos campos reais (e adicionar um `fileCsvSource` se o export
for CSV). O resto do pipeline já funciona sobre a fixture.
