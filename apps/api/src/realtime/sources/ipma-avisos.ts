import type { EventRecord, RealtimeSource } from "../types";

// Mapa idAreaAviso → [lat, lng, nome]
const DISTRITO: Record<string, [number, number, string]> = {
  AVR:     [40.64,  -8.65, "Aveiro"],
  BJA:     [38.02,  -7.86, "Beja"],
  BRG:     [41.55,  -8.43, "Braga"],
  BGC:     [41.81,  -6.76, "Bragança"],
  CBR:     [40.21,  -8.43, "Coimbra"],
  CTB:     [39.82,  -7.49, "Castelo Branco"],
  EVR:     [38.57,  -7.91, "Évora"],
  FAR:     [37.02,  -7.93, "Faro"],
  GDA:     [40.54,  -7.27, "Guarda"],
  LRA:     [39.74,  -8.81, "Leiria"],
  LSB:     [38.72,  -9.14, "Lisboa"],
  PTG:     [39.29,  -7.43, "Portalegre"],
  PTO:     [41.15,  -8.61, "Porto"],
  STM:     [39.23,  -8.69, "Santarém"],
  STB:     [38.52,  -8.89, "Setúbal"],
  VCT:     [41.69,  -8.83, "Viana do Castelo"],
  VRL:     [41.30,  -7.74, "Vila Real"],
  VIS:     [40.66,  -7.91, "Viseu"],
  MADEIRA: [32.65, -16.91, "Madeira"],
  ACE:     [37.74, -25.67, "Açores"],
};

const LEVEL_SEV: Record<string, string> = {
  yellow: "amarelo",
  orange: "laranja",
  red:    "vermelho",
};

/** Mapeia avisos do IPMA para EventRecord[] (função pura, testável). */
export function mapAvisos(arr: any[]): EventRecord[] {
  return (arr ?? [])
    .filter((x) => {
      const lvl = String(x?.awarenessLevelID ?? "").toLowerCase();
      return lvl === "yellow" || lvl === "orange" || lvl === "red";
    })
    .flatMap((x) => {
      const area = String(x?.idAreaAviso ?? "").toUpperCase();
      const coords = DISTRITO[area];
      if (!coords) return [];

      const [lat, lng, distrito] = coords;
      const lvl = String(x.awarenessLevelID).toLowerCase() as keyof typeof LEVEL_SEV;
      const typeName = String(x.awarenessTypeName ?? "Aviso");
      const startTime = String(x.startTime ?? "");

      return [{
        id: `ipma-aviso-${area}-${typeName}-${startTime}`,
        source: "ipma.pt",
        type: "aviso-meteo",
        title: `${typeName} — ${distrito}`,
        description: x.text ? String(x.text).slice(0, 400) : null,
        severity: LEVEL_SEV[lvl] ?? null,
        lat,
        lng,
        region: distrito,
        occurredAt: startTime || null,
        url: "https://www.ipma.pt/pt/otempo/prev-sam/",
        raw: x,
      } as EventRecord];
    });
}

export const ipmaAvisos: RealtimeSource = {
  name: "IPMA Avisos",
  type: "aviso-meteo",
  intervalMs: 30 * 60 * 1000,
  async run(): Promise<EventRecord[]> {
    try {
      const res = await fetch(
        "https://api.ipma.pt/open-data/forecast/warnings/warnings_www.json"
      );
      if (!res.ok) return [];
      const json: any = await res.json();
      return mapAvisos(Array.isArray(json) ? json : []);
    } catch {
      return [];
    }
  },
};
