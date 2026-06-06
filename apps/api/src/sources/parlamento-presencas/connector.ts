/**
 * Conector "Presenças às Reuniões Plenárias" (Assembleia da República).
 *
 * Fonte:  parlamento.pt → Deputados → "Presenças às Reuniões Plenárias".
 *   Índice : /DeputadoGP/Paginas/reunioesplenarias.aspx
 *             (lista de sessões da legislatura selecionada; cada linha tem o link
 *              data → DetalheReuniaoPlenaria.aspx?BID=<id> e um link "Número" para
 *              o PDF da agenda com nome Fich=<LEG>_<SL>_<NR>_<data>.pdf que codifica
 *              a legislatura — usado para anotar cada sessão.)
 *   Detalhe: /DeputadoGP/Paginas/DetalheReuniaoPlenaria.aspx?BID=<id>
 *             (230 linhas, uma por deputado: nome + grupo parlamentar + estado).
 *
 * Fluxo (tolerante; um erro numa sessão não interrompe as restantes):
 *   1. GET do índice → parseSessionIndex() (puro) → lista de sessões (BID + data +
 *      legislatura). Tolerante: sem índice, devolve [].
 *   2. Para cada sessão (até `maxSessions`): GET do detalhe → archiveRaw (snapshot
 *      dos bytes HTML) → parsePresencas() (puro) → acumula linhas.
 *   3. upsertParliamentaryAttendance() de tudo no fim.
 *
 * NOTA: a fonte alternativa labs.tretas.org/attendance está atrás de um desafio
 *   Cloudflare (HTTP 403 "Just a moment…" a clientes automatizados, verificado ao
 *   vivo em 2026-06-05). Por isso usa-se a fonte OFICIAL parlamento.pt. Ver
 *   docs/data-catalog.md.
 */

import { archiveRaw } from "../../repo/source-files";
import {
  parsePresencas,
  type AttendanceRow,
} from "./parse";
import {
  upsertParliamentaryAttendance,
  type ParliamentaryAttendance,
} from "../../repo/parliamentary-attendance";

const SOURCE = "parlamento.pt/presencas";
const BASE = "https://www.parlamento.pt";
const INDEX_URL = `${BASE}/DeputadoGP/Paginas/reunioesplenarias.aspx`;
const DETAIL_URL = (bid: string) =>
  `${BASE}/DeputadoGP/Paginas/DetalheReuniaoPlenaria.aspx?BID=${bid}`;
const TIMEOUT_MS = 30_000;
const DELAY_MS = 1500;

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

export interface SessionRef {
  sessionId: string;          // BID
  sessionDate: string | null; // ISO
  legislatura: string | null; // ex.: "XVII"
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Parser PURO do índice de reuniões plenárias.
 * Extrai, por sessão, o BID, a data e a legislatura.
 *
 * Estrutura real:
 *   <a ...hplData... href="...DetalheReuniaoPlenaria.aspx?BID=376699">2026-06-03</a>
 *   <a ...hplNumero... href="...doc.pdf?...&Fich=XVII_1_98_2026-06-03.pdf">…</a>
 * A legislatura vem do nome do PDF (Fich=<LEG>_…) ou, em fallback, do seletor
 * "Legislatura XVII [..]" no topo da página.
 */
export function parseSessionIndex(html: string): SessionRef[] {
  if (!html || !html.trim()) return [];

  // Legislatura "global" da página (fallback): "Legislatura XVII [..]".
  const pageLegM = html.match(/Legislatura\s+([IVX]{1,6})\s*\[/i);
  const pageLeg = pageLegM ? pageLegM[1].toUpperCase() : null;

  // Mapa data → legislatura, a partir dos nomes de PDF (Fich=<LEG>_<SL>_<NR>_<data>.pdf).
  const dateToLeg = new Map<string, string>();
  const fichRe = /Fich=([IVX]{1,6})_\d+_\d+_(\d{4}-\d{2}-\d{2})\.pdf/gi;
  let fm: RegExpExecArray | null;
  while ((fm = fichRe.exec(html)) !== null) {
    dateToLeg.set(fm[2], fm[1].toUpperCase());
  }

  // Âncoras de data → BID.
  const dataRe =
    /id="[^"]*hplData[^"]*"[^>]*href="[^"]*DetalheReuniaoPlenaria\.aspx\?BID=(\d+)"[^>]*>\s*([\d-]+)?\s*<\/a>/gi;
  const out: SessionRef[] = [];
  const seen = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = dataRe.exec(html)) !== null) {
    const bid = m[1];
    if (seen.has(bid)) continue;
    seen.add(bid);
    const dateM = (m[2] ?? "").match(/\d{4}-\d{2}-\d{2}/);
    const sessionDate = dateM ? dateM[0] : null;
    const legislatura =
      (sessionDate && dateToLeg.get(sessionDate)) || pageLeg || null;
    out.push({ sessionId: bid, sessionDate, legislatura });
  }

  // Fallback: se o id="hplData" mudar, apanha qualquer link de detalhe.
  if (out.length === 0) {
    const anyRe = /DetalheReuniaoPlenaria\.aspx\?BID=(\d+)/gi;
    while ((m = anyRe.exec(html)) !== null) {
      const bid = m[1];
      if (seen.has(bid)) continue;
      seen.add(bid);
      out.push({ sessionId: bid, sessionDate: null, legislatura: pageLeg });
    }
  }

  return out;
}

function toRepoRow(r: AttendanceRow): ParliamentaryAttendance {
  return {
    id: r.id,
    legislatura: r.legislatura,
    sessionDate: r.sessionDate,
    sessionId: r.sessionId,
    sessionType: r.sessionType,
    deputyId: r.deputyId,
    deputyName: r.deputyName,
    party: r.party,
    status: r.status,
    reason: r.reason,
    raw: r.raw,
  };
}

export interface IngestAttendanceResult {
  sessions: number;        // sessões descobertas no índice
  sessionsParsed: number;  // sessões com detalhe descarregado + parseado
  rows: number;            // linhas (deputado × sessão) upserted
}

/**
 * Ingestão principal das presenças às reuniões plenárias.
 *
 * @param opts.maxSessions  limita o número de sessões a descarregar (default 25;
 *        cada detalhe são ~800 KB de HTML). Útil para corridas incrementais.
 */
export async function ingestParliamentaryAttendance(
  opts: { maxSessions?: number } = {},
): Promise<IngestAttendanceResult> {
  const maxSessions = opts.maxSessions ?? 25;

  // 1) Índice → lista de sessões.
  let indexHtml = "";
  try {
    const res = await fetch(INDEX_URL, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) {
      indexHtml = await res.text();
    } else {
      console.warn(`[presencas] índice HTTP ${res.status} — sem sessões`);
    }
  } catch (err) {
    console.warn(
      `[presencas] índice falhou (${(err as any)?.message ?? err}) — sem sessões`,
    );
  }

  const sessions = parseSessionIndex(indexHtml).slice(0, maxSessions);
  if (sessions.length === 0) {
    console.warn("[presencas] 0 sessões no índice (fonte indisponível ou layout mudou)");
    return { sessions: 0, sessionsParsed: 0, rows: 0 };
  }
  console.log(`[presencas] ${sessions.length} sessões a processar (max=${maxSessions})`);

  // 2) Detalhe de cada sessão.
  let sessionsParsed = 0;
  const toUpsert: ParliamentaryAttendance[] = [];

  for (const s of sessions) {
    const url = DETAIL_URL(s.sessionId);
    try {
      await sleep(DELAY_MS);
      const res = await fetch(url, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        console.warn(`[presencas] sessão ${s.sessionId}: HTTP ${res.status}`);
        continue;
      }
      const html = await res.text();
      const bytes = Buffer.from(html, "utf-8");

      // Snapshot dos bytes originais (independência de terceiros).
      await archiveRaw(
        {
          source: SOURCE,
          kind: "html",
          fileName: `reuniao-${s.legislatura ?? "x"}-${s.sessionDate ?? s.sessionId}.html`,
          url,
          meta: {
            session_id: s.sessionId,
            legislatura: s.legislatura,
            session_date: s.sessionDate,
          },
        },
        bytes,
      );

      const parsed = parsePresencas(html, {
        sessionId: s.sessionId,
        legislatura: s.legislatura,
        sessionDate: s.sessionDate,
        sourceUrl: url,
      });
      if (parsed.length === 0) {
        console.warn(`[presencas] sessão ${s.sessionId}: 0 linhas (layout mudou?)`);
        continue;
      }
      sessionsParsed++;
      console.log(
        `[presencas] sessão ${s.sessionId} (${s.sessionDate}): ${parsed.length} deputados`,
      );
      for (const p of parsed) toUpsert.push(toRepoRow(p));
    } catch (err) {
      console.warn(
        `[presencas] sessão ${s.sessionId} erro:`,
        (err as any)?.message ?? err,
      );
    }
  }

  let rows = 0;
  if (toUpsert.length > 0) rows = await upsertParliamentaryAttendance(toUpsert);

  return { sessions: sessions.length, sessionsParsed, rows };
}
