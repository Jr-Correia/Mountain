/**
 * Parser puro do conector PROCIV / ANEPC — ocorrências de Proteção Civil.
 *
 * Fonte: Autoridade Nacional de Emergência e Proteção Civil (ANEPC), via o
 * feed público de ocorrências em api.fogos.pt, que espelha o SADO (Sistema de
 * Apoio à Decisão Operacional) da ANEPC. Cada registo é uma ocorrência
 * despachada: incêndios (rurais e urbanos), acidentes rodoviários, buscas e
 * resgates, inundações, riscos tecnológicos (gás/químicos) e operações.
 *
 * 100% puro: sem IO, sem BD, sem rede. Importa apenas tipos. Testável contra
 * fixture real. Mapeia a taxonomia familiaName/natureza da ANEPC para os
 * `type` da tabela `events`.
 */

import type { EventRecord } from "../../realtime/types";

/** Registo cru de ocorrência tal como vem do feed SADO/ANEPC. */
export interface ProcivOccurrence {
  _id?: { $id?: string } | string;
  id?: string | number;
  sadoId?: string | number;
  date?: string;          // "DD-MM-YYYY"
  hour?: string;          // "HH:MM"
  dateTime?: { sec?: number } | null;
  location?: string;
  district?: string | null;
  concelho?: string | null;
  freguesia?: string | null;
  dico?: string | null;
  lat?: number | string | null;
  lng?: number | string | null;
  naturezaCode?: string | null;
  natureza?: string | null;
  especieName?: string | null;
  familiaName?: string | null;
  status?: string | null;
  statusCode?: number | null;
  statusColor?: string | null;
  important?: boolean | null;
  man?: number | null;
  terrain?: number | null;
  aerial?: number | null;
  isFire?: boolean | null;
  regiao?: string | null;
  [k: string]: unknown;
}

export interface ProcivFeed {
  success?: boolean;
  data?: ProcivOccurrence[];
}

/** Tipos de evento normalizados para a tabela `events`. */
export type ProcivType =
  | "incêndio"
  | "incêndio-urbano"
  | "acidente"
  | "resgate"
  | "cheia"
  | "risco-tecnológico"
  | "operação"
  | "proteção-civil";

function norm(s: unknown): string {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

/**
 * Classifica uma ocorrência ANEPC num `type` de evento, com base em
 * familiaName + natureza + flag isFire. A ordem das regras importa
 * (mais específicas primeiro).
 */
export function classifyOccurrence(o: ProcivOccurrence): ProcivType {
  const fam = norm(o.familiaName);
  const nat = norm(o.natureza);
  const text = `${fam} ${nat}`;

  // Incêndios florestais/rurais — flag explícita do feed ou natureza típica.
  if (o.isFire === true) return "incêndio";
  if (/\b(mato|agricola|povoamento florestal|floresta|rural)\b/.test(nat)) return "incêndio";

  // Inundações / cheias (família Riscos Mistos + abastecimento/água/inundação).
  if (/inunda|cheia|alagament|abastecimento de agua|agua a popula/.test(text)) return "cheia";

  // Resgates / buscas (pessoas e animais).
  if (/busca e resgate|resgate|salvament|desencarcer/.test(text)) return "resgate";

  // Acidentes rodoviários / quedas / traumas.
  if (/colisao|despiste|atropelamento|acidente|capotament/.test(text)) return "acidente";

  // Riscos tecnológicos: incêndios urbanos vs. gás/químicos/industriais.
  if (fam.includes("riscos tecnologicos") || fam.includes("risco tecnologico")) {
    if (/habitacional|urban|edificio|comercial/.test(nat)) return "incêndio-urbano";
    return "risco-tecnológico";
  }
  if (/fuga de gas|quimico|nuclear|radiolog|explosao|colapso/.test(text)) return "risco-tecnológico";
  if (/habitacional|incendio urbano/.test(text)) return "incêndio-urbano";

  // Operações nacionais / estados de alerta / pré-posicionamento.
  if (fam.includes("operac") || /estado de alerta|pre-posicionament|operacoes nacionais/.test(text)) {
    return "operação";
  }

  return "proteção-civil";
}

/**
 * Deriva uma severidade (verde|laranja|vermelho|null) a partir do estado SADO.
 * `important` é o sinal mais forte (ocorrência significativa → vermelho).
 * Ocorrências em curso com cor de estado "quente" → laranja. Concluídas → null.
 */
export function procivSeverity(o: ProcivOccurrence): string | null {
  if (o.important === true) return "vermelho";
  const status = norm(o.status);
  if (/conclus|vigilanc|encerrad|falso alarme/.test(status)) return null;
  // Em curso / despacho / a caminho: estado operacional ativo.
  if (/em curso|despacho|chegada|deslocac|1.? alerta/.test(status)) return "laranja";
  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Timestamp ISO da ocorrência: prefere epoch (dateTime.sec); cai para date+hour. */
export function procivOccurredAt(o: ProcivOccurrence): string | null {
  const sec = o.dateTime && typeof o.dateTime === "object" ? o.dateTime.sec : undefined;
  if (typeof sec === "number" && Number.isFinite(sec) && sec > 0) {
    return new Date(sec * 1000).toISOString();
  }
  const d = o.date ? String(o.date) : "";
  const m = d.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const h = o.hour && /^\d{1,2}:\d{2}/.test(String(o.hour))
    ? "T" + String(o.hour).slice(0, 5).replace(/^(\d):/, "0$1:")
    : "";
  // Garante HH com 2 dígitos quando aplicável.
  if (h) {
    const hm = String(o.hour).slice(0, 5).split(":");
    return `${iso}T${pad2(Number(hm[0]))}:${pad2(Number(hm[1]))}`;
  }
  return iso;
}

function toNum(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function occurrenceId(o: ProcivOccurrence): string | null {
  const raw =
    (typeof o.id === "string" || typeof o.id === "number" ? o.id : undefined) ??
    (typeof o.sadoId === "string" || typeof o.sadoId === "number" ? o.sadoId : undefined) ??
    (o._id && typeof o._id === "object" ? o._id.$id : typeof o._id === "string" ? o._id : undefined);
  return raw != null && String(raw).length > 0 ? `prociv-${raw}` : null;
}

function buildTitle(o: ProcivOccurrence, type: ProcivType): string {
  const what = String(o.natureza || o.especieName || o.familiaName || "Ocorrência").trim();
  const place = String(o.location || o.concelho || o.district || o.freguesia || "").trim();
  return place ? `${what} — ${place}` : what;
}

function buildDescription(o: ProcivOccurrence): string | null {
  const parts: string[] = [];
  if (o.status) parts.push(`Estado: ${o.status}`);
  if (typeof o.man === "number" && o.man > 0) parts.push(`${o.man} operacionais`);
  if (typeof o.terrain === "number" && o.terrain > 0) parts.push(`${o.terrain} veículos`);
  if (typeof o.aerial === "number" && o.aerial > 0) parts.push(`${o.aerial} aéreos`);
  if (o.familiaName) parts.push(String(o.familiaName));
  return parts.length ? parts.join(" · ") : null;
}

/**
 * Mapeia o feed de ocorrências ANEPC para EventRecord[]. Descarta registos sem
 * coordenadas válidas ou sem id (não-geolocalizáveis na tabela `events`).
 */
export function mapProciv(feed: ProcivFeed | null | undefined): EventRecord[] {
  const arr = feed?.data;
  if (!Array.isArray(arr)) return [];

  const out: EventRecord[] = [];
  for (const o of arr) {
    if (!o || typeof o !== "object") continue;
    const id = occurrenceId(o);
    const lat = toNum(o.lat);
    const lng = toNum(o.lng);
    if (!id || lat == null || lng == null) continue;

    const type = classifyOccurrence(o);
    out.push({
      id,
      source: "prociv.anepc",
      type,
      title: buildTitle(o, type),
      description: buildDescription(o),
      severity: procivSeverity(o),
      lat,
      lng,
      region: o.district || o.concelho || o.regiao || null,
      occurredAt: procivOccurredAt(o),
      url: "https://prociv.gov.pt",
      raw: o,
    });
  }
  return out;
}
