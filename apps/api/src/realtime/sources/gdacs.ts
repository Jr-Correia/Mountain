import type { EventRecord, RealtimeSource } from "../types";

const TYPE: Record<string, string> = { EQ: "sismo", TC: "tempestade", FL: "cheia", DR: "seca", WF: "incêndio", VO: "vulcão", TS: "tsunami" };
const SEV: Record<string, string> = { Green: "verde", Orange: "laranja", Red: "vermelho" };

/** Mapeia o GeoJSON do GDACS para EventRecord[] (função pura, testável). */
export function mapGdacs(json: any): EventRecord[] {
  const feats: any[] = json?.features ?? [];
  return feats.map((f: any) => {
    const p = f?.properties ?? {};
    const coords = f?.geometry?.coordinates ?? [];
    return {
      id: "gdacs-" + (p.eventid ?? "") + "-" + (p.episodeid ?? ""),
      source: "gdacs.org",
      type: TYPE[p.eventtype] ?? "desastre",
      title: p.name || p.description || `${p.eventtype ?? "Evento"} (GDACS)`,
      description: p.htmldescription ? String(p.htmldescription).replace(/<[^>]+>/g, "").slice(0, 300) : (p.description ?? null),
      severity: SEV[p.alertlevel] ?? null,
      lng: typeof coords[0] === "number" ? coords[0] : null,
      lat: typeof coords[1] === "number" ? coords[1] : null,
      region: p.country ?? null,
      occurredAt: p.fromdate ?? null,
      url: typeof p.url?.report === "string" ? p.url.report : null,
      raw: p,
    } as EventRecord;
  });
}

export const gdacs: RealtimeSource = {
  name: "GDACS",
  type: "desastre",
  intervalMs: 30 * 60 * 1000,
  async run() {
    const res = await fetch("https://www.gdacs.org/gdacsapi/api/events/geteventlist/MAP");
    if (!res.ok) return [];
    return mapGdacs(await res.json());
  },
};
