// P0 — Poder político: tipos de domínio.

export interface Party {
  id: string;      // sigla normalizada, ex. 'PS', 'PSD', 'AD'
  name: string;
  spectrum: string | null; // esquerda | centro-esquerda | centro | centro-direita | direita
  color: string | null;    // hex para a UI
  founded: string | null;  // "YYYY-MM-DD"
}

export interface Government {
  id: string;        // 'gov-1'..'gov-25'
  number: number;    // nº constitucional
  name: string;      // 'XXIV Governo Constitucional'
  pm: string;
  parties: string[]; // ids de Party
  startDate: string; // "YYYY-MM-DD"
  endDate: string | null;
  notes: string | null;
}

export interface OfficeHolder {
  id: number;          // bigserial
  holder: string;
  office: string;      // 'Primeiro-Ministro' | 'Presidente da República' | 'Ministro das Finanças' ...
  organization: string | null;
  party: string | null;
  startDate: string;   // "YYYY-MM-DD"
  endDate: string | null;
  governmentId: string | null;
}

export interface Election {
  id: string;      // 'leg-2024'
  type: string;    // legislativas | presidenciais | autarquicas | europeias
  date: string;    // "YYYY-MM-DD"
  results: Record<string, number>; // { "PS": 28.7, ... }
  turnout: number | null;
  winner: string | null;
}

export interface Mandate {
  id: number;
  municipality: string;
  holder: string;
  party: string | null;
  startDate: string;
  endDate: string | null;
}

/** Contexto de poder numa data concreta — resposta a whoGoverned(date). */
export interface PowerContext {
  date: string;
  government: Government | null;
  primeMinister: OfficeHolder | null;
  president: OfficeHolder | null;
  financeMinister: OfficeHolder | null;
  otherOfficeholders: OfficeHolder[];
}

export interface GovernmentWithStats extends Government {
  contractCount: number;
  totalSpendingEur: number;
  signalCount: number;
}

export type TimelineItemKind = "government" | "election" | "event" | "signal";

export interface TimelineItem {
  date: string;
  kind: TimelineItemKind;
  title: string;
  description: string | null;
  meta: Record<string, unknown>;
}
