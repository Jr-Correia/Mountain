/**
 * Fonte realtime PROCIV / ANEPC — ocorrências de Proteção Civil.
 *
 * Liga-se ao daemon de eventos (registry → scheduler → upsertEvents). Reutiliza
 * o parser puro `mapProciv` do conector. A diferença face a `fogos.ts` (que é
 * focado em incêndios) é que esta fonte abrange a taxonomia COMPLETA da ANEPC
 * (acidentes, resgates, inundações, riscos tecnológicos, operações) e classifica
 * cada ocorrência num `type` específico.
 *
 * Para arquivo cru + métricas de ingestão, usar o conector `ingestProciv`
 * (script `bun run ingest:prociv`). Esta fonte realtime é leve: só fetch+map.
 */

import type { EventRecord, RealtimeSource } from "../types";
import { mapProciv, type ProcivFeed } from "../../sources/prociv/parse";

const TIMEOUT_MS = 30_000;

const FEEDS = [
  "https://api.fogos.pt/v2/incidents/active",
  "https://api.fogos.pt/v2/incidents/search?all=1&page=1",
];

export const prociv: RealtimeSource = {
  name: "PROCIV/ANEPC",
  type: "proteção-civil",
  intervalMs: 5 * 60 * 1000,
  async run(): Promise<EventRecord[]> {
    const seen = new Map<string, EventRecord>();
    for (const url of FEEDS) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) continue;
        const feed = (await res.json()) as ProcivFeed;
        for (const e of mapProciv(feed)) seen.set(e.id, e);
      } catch {
        /* endpoint em baixo — degrada silenciosamente */
      }
    }
    return [...seen.values()];
  },
};
