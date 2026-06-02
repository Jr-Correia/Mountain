import { Hono } from "hono";
import {
  revolvingDoorCached,
  offshoreContractorsCached,
  preElectionSpikesCached,
} from "../analysis/integrity";

export const integrity = new Hono();

/**
 * GET /integrity/revolving-door
 * Cruza titulares de cargos públicos com adjudicatários por nome completo.
 * ⚠️ Indícios FRACOS (possível homonímia) — cada item inclui `note` e `confidence`.
 */
integrity.get("/revolving-door", async (c) => c.json(await revolvingDoorCached()));

/** GET /integrity/offshore — adjudicatários em jurisdições offshore/risco fiscal. */
integrity.get("/offshore", async (c) => c.json(await offshoreContractorsCached()));

/** GET /integrity/pre-election?windowDays=90 — adjudicações antes de cada eleição. */
integrity.get("/pre-election", async (c) => {
  const raw = c.req.query("windowDays");
  const windowDays = raw ? Math.max(1, Math.min(365, parseInt(raw, 10) || 90)) : 90;
  return c.json(await preElectionSpikesCached(windowDays));
});
