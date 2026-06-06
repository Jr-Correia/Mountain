import { ipmaSeismic } from "./sources/ipma-seismic";
import { gdacs } from "./sources/gdacs";
import { news } from "./sources/news";
import { fogos } from "./sources/fogos";
import { ipmaAvisos } from "./sources/ipma-avisos";
import { prociv } from "./sources/prociv";
import type { RealtimeSource } from "./types";

// Catálogo de fontes em tempo real (pluggable — adicionar aqui novos conectores).
export const sources: RealtimeSource[] = [ipmaSeismic, gdacs, news, fogos, ipmaAvisos, prociv];
