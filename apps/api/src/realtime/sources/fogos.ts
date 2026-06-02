import type { EventRecord, RealtimeSource } from "../types";

function toISO(d: any, hour?: any): string | null {
  if (!d) return null;
  const m = String(d).match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return null;
  const h = hour && /^\d{1,2}:\d{2}/.test(String(hour)) ? "T" + String(hour).slice(0, 5) : "";
  return `${m[3]}-${m[2]}-${m[1]}${h}`;
}

/** Mapeia ocorrências do Fogos.pt para EventRecord[] (função pura, testável). */
export function mapFogos(arr: any[]): EventRecord[] {
  return (arr ?? []).filter((x) => x && x.lat && x.lng).map((x) => {
    const isFire = !!x.isFire || /incend|fogo|rural|mato|florest/i.test(`${x.natureza ?? ""} ${x.especieName ?? ""}`);
    return {
      id: "fogos-" + (x._id || x.id),
      source: "fogos.pt",
      type: isFire ? "incêndio" : "proteção-civil",
      title: `${x.natureza || x.especieName || "Ocorrência"} — ${x.location || x.concelho || x.district || ""}`.trim(),
      description: x.status ? `Estado: ${x.status}${x.man ? ` · ${x.man} operacionais` : ""}` : null,
      severity: x.important ? "laranja" : x.statusColor === "red" ? "vermelho" : null,
      lat: Number(x.lat),
      lng: Number(x.lng),
      region: x.district || x.concelho || null,
      occurredAt: toISO(x.date, x.hour),
      url: null,
      raw: x,
    } as EventRecord;
  });
}

export const fogos: RealtimeSource = {
  name: "Fogos.pt",
  type: "incêndio",
  intervalMs: 5 * 60 * 1000,
  async run() {
    const out: EventRecord[] = [];
    for (const url of ["https://api.fogos.pt/v2/incidents/active", "https://api.fogos.pt/v2/incidents/search?all=1"]) {
      try {
        const r = await fetch(url);
        if (!r.ok) continue;
        const j: any = await r.json();
        out.push(...mapFogos(j.data ?? []));
      } catch { /* fonte em baixo */ }
    }
    return out;
  },
};
