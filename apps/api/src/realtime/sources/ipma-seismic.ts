import type { EventRecord, RealtimeSource } from "../types";

function hash(s: string) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

/** Mapeia o JSON de sismos do IPMA para EventRecord[] (função pura, testável). */
export function mapIpmaSeismic(json: any): EventRecord[] {
  const data: any[] = json?.data ?? [];
  const out: EventRecord[] = [];
  for (const d of data) {
    const mag = parseFloat(d.magnitud);
    const magOk = Number.isFinite(mag) && mag > -90;
    const lat = parseFloat(d.lat), lng = parseFloat(d.lon);
    out.push({
      id: "ipma-" + (d.sismoId || hash(`${d.time}|${d.lat}|${d.lon}|${d.magnitud}`)),
      source: "api.ipma.pt",
      type: "sismo",
      title: `Sismo M${magOk ? mag.toFixed(1) : "?"} — ${d.obsRegion ?? "?"}`,
      description: d.sensed ? "Sentido pela população" : null,
      severity: magOk ? (mag >= 4 ? "vermelho" : mag >= 3 ? "laranja" : "verde") : null,
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      region: d.obsRegion ?? null,
      occurredAt: d.time ? String(d.time).replace(" ", "T") : null,
      url: null,
      raw: d,
    });
  }
  return out;
}

export const ipmaSeismic: RealtimeSource = {
  name: "IPMA Sismos",
  type: "sismo",
  intervalMs: 5 * 60 * 1000,
  async run() {
    const res = await fetch("https://api.ipma.pt/open-data/observation/seismic/7.json");
    if (!res.ok) return [];
    return mapIpmaSeismic(await res.json());
  },
};
