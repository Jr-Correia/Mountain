import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { listIndicators, indicatorThemes, getIndicatorSeries } from "../repo/indicators";

export const indicators = new Hono();

// Catálogo de indicadores (filtra por tema/fonte/texto). Cacheado — só muda na ingestão.
indicators.get("/", async (c) => {
  const { theme, source, q, limit, offset } = c.req.query();
  const data = await cached(
    `indicators:list:${theme ?? ""}:${source ?? ""}:${q ?? ""}:${limit ?? ""}:${offset ?? ""}`,
    ANALYSIS_TTL,
    () => listIndicators({
      theme, source, q,
      limit: limit ? Number(limit) : undefined,
      offset: offset ? Number(offset) : undefined,
    }),
  );
  return c.json(data);
});

// Temas disponíveis com contagem (para a navegação).
indicators.get("/themes", async (c) =>
  c.json(await cached("indicators:themes", ANALYSIS_TTL, indicatorThemes)));

// Série de um indicador: /indicators/ine:0008074?region=Portugal&from=2010&to=2022
// O {.+} no parâmetro permite o ":" no id (ex. "ine:0008074").
indicators.get("/:id{.+}", async (c) => {
  const id = c.req.param("id");
  const { region, from, to } = c.req.query();
  const res = await getIndicatorSeries(id, {
    region: region || undefined,
    fromYear: from ? Number(from) : undefined,
    toYear: to ? Number(to) : undefined,
  });
  if (!res) return c.json({ error: "indicador não encontrado" }, 404);
  return c.json(res);
});
