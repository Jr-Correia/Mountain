export interface EventRecord {
  id: string;
  source: string;
  type: string;       // sismo, cheia, incêndio, tempestade, desastre, ...
  title: string;
  description: string | null;
  severity: string | null; // verde | laranja | vermelho | null
  lat: number | null;
  lng: number | null;
  region: string | null;
  occurredAt: string | null; // ISO
  url: string | null;
  raw: unknown;
}

export interface RealtimeSource {
  name: string;
  type: string;
  intervalMs: number;
  run(): Promise<EventRecord[]>;
}
