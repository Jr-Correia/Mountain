/**
 * Parser PURO (sem IO, import-free) das "Presenças às Reuniões Plenárias" da
 * Assembleia da República.
 *
 * Fonte:  parlamento.pt → Deputados → "Presenças às Reuniões Plenárias".
 *   Detalhe de uma sessão:
 *     /DeputadoGP/Paginas/DetalheReuniaoPlenaria.aspx?BID=<id>
 *   A página lista 230 linhas (uma por deputado), cada uma com:
 *     - Nome    : <a id="...hplDeputado" href="...Biografia.aspx?BID=<depId>">Nome</a>
 *     - Partido : <span id="...lblGP" ...>PSD</span>
 *     - Estado  : <span id="...lblPresenca" ...>Presença (P)</span>
 *     - Motivo  : <span id="...lblMotivo" ...>…</span>  (vazio quando presente)
 *   O título da sessão aparece em:
 *     <span id="...lblHeader" ...>Reunião Plenária Ordinária de 2026-06-03.</span>
 *
 * Estados crus observados (XVII, 2026-06-03) e o seu mapeamento canónico:
 *   "Presença (P)"                          → presente
 *   "Falta ao Quórum de Votação"            → falta_injustificada
 *   "Ausência em Missão Parlamentar (AMP)"  → ausencia_missao
 *   "Presença Noutro Órgão (PNO)"           → presente_outro_orgao
 *   (qualquer "falta justificada"/"falta" → falta_justificada/falta_injustificada)
 *
 * Saída: AttendanceRow[] — uma linha por (sessão × deputado).
 *        Liga-se a politicians.name (deputy_name) e a parties (party).
 */

export interface AttendanceRow {
  id: string;
  legislatura: string | null;
  sessionDate: string | null;   // ISO "YYYY-MM-DD"
  sessionId: string | null;     // BID da reunião
  sessionType: string | null;   // "Ordinária" | "Extraordinária" | …
  deputyId: string | null;      // BID da biografia do deputado
  deputyName: string | null;
  party: string | null;
  status: string;               // canónico (ver STATUS_MAP)
  reason: string | null;
  raw: Record<string, unknown>;
}

export interface ParsePresencasOptions {
  /** BID da reunião (session_id). Se ausente, tenta extrair do HTML/URL. */
  sessionId?: string | null;
  /** Legislatura (ex.: "XVII"). Vem do índice/PDF; o detalhe não a indica sempre. */
  legislatura?: string | null;
  /** Data da sessão (ISO). Se ausente, extrai-se do título. */
  sessionDate?: string | null;
  /** URL de origem, para o raw. */
  sourceUrl?: string | null;
}

// ── helpers (import-free) ─────────────────────────────────────────────────────

/** Descodifica as entidades HTML mais comuns + numéricas. */
function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ");
}

/** Remove tags e normaliza espaços; devolve null se vazio. */
function stripTags(s: string): string | null {
  const t = decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
  return t === "" ? null : t;
}

/** Slug ASCII minimal para compor ids estáveis (sem dependências). */
function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * Normaliza o estado cru da AR para um valor canónico.
 * Defensivo: regras por palavra-chave, robusto a variações futuras.
 */
export function normalizeStatus(raw: string | null): string {
  if (!raw) return "desconhecido";
  const s = raw.toLowerCase();

  // Missão parlamentar / representação institucional → ausência justificada de missão.
  if (/miss[ãa]o parlamentar|\bamp\b/.test(s)) return "ausencia_missao";
  // Presença noutro órgão (comissão, etc.) — conta como presente noutro órgão.
  if (/noutro [óo]rg[ãa]o|\bpno\b/.test(s)) return "presente_outro_orgao";
  // Falta ao quórum / falta injustificada.
  if (/falta\s+injustificada/.test(s)) return "falta_injustificada";
  if (/falta\s+justificada/.test(s)) return "falta_justificada";
  if (/qu[óo]rum/.test(s)) return "falta_injustificada";
  // Presença genérica.
  if (/presen[çc]a|\(p\)|^p$|presente/.test(s)) return "presente";
  // Qualquer "falta"/"ausência" remanescente → falta injustificada (conservador).
  if (/\bfalta\b|aus[êe]ncia/.test(s)) return "falta_injustificada";
  return "desconhecido";
}

/** Extrai legislatura romana (I..XX) de um texto, ou null. */
function extractLegislatura(s: string): string | null {
  const m = s.match(/Legislatura\s+([IVX]{1,6})\b/i);
  if (m) return m[1].toUpperCase();
  // Padrão do nome de ficheiro PDF: "XVII_1_98_2026-06-03.pdf"
  const f = s.match(/\b([IVX]{1,6})_\d+_\d+_\d{4}-\d{2}-\d{2}/);
  return f ? f[1].toUpperCase() : null;
}

/**
 * Extrai metadados da sessão a partir do bloco de título.
 * Ex.: "Reunião Plenária Ordinária de 2026-06-03." →
 *      { sessionType: "Ordinária", sessionDate: "2026-06-03" }
 */
export function parseSessionTitle(
  title: string,
): { sessionType: string | null; sessionDate: string | null } {
  const t = decodeEntities(title);
  const dateM = t.match(/(\d{4}-\d{2}-\d{2})/);
  const sessionDate = dateM ? dateM[1] : null;
  const typeM = t.match(/Reuni[ãa]o Plen[áa]ria\s+([A-Za-zÀ-ÿ]+)\s+de/i);
  const sessionType = typeM ? typeM[1] : null;
  return { sessionType, sessionDate };
}

// ── parser principal ──────────────────────────────────────────────────────────

/**
 * Parseia o HTML de UMA página de detalhe de reunião plenária.
 * Devolve uma linha por deputado.
 */
export function parsePresencas(
  html: string,
  opts: ParsePresencasOptions = {},
): AttendanceRow[] {
  if (!html || !html.trim()) return [];

  // 1) Metadados da sessão.
  // Título: span com id que termina em "lblHeader".
  let titleText: string | null = null;
  const headerM = html.match(/id="[^"]*lblHeader[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
  if (headerM) titleText = stripTags(headerM[1]);
  if (!titleText) {
    // Fallback: qualquer "Reunião Plenária … de YYYY-MM-DD".
    const anyM = html.match(/Reuni[ãa]o Plen[áa]ria[^<.]*\d{4}-\d{2}-\d{2}/i);
    if (anyM) titleText = decodeEntities(anyM[0]);
  }

  const titleMeta = titleText
    ? parseSessionTitle(titleText)
    : { sessionType: null, sessionDate: null };

  const legislatura =
    opts.legislatura ??
    (titleText ? extractLegislatura(titleText) : null) ??
    extractLegislatura(opts.sourceUrl ?? "");
  const sessionDate = opts.sessionDate ?? titleMeta.sessionDate;
  const sessionType = titleMeta.sessionType;
  const sessionId =
    opts.sessionId ??
    (opts.sourceUrl?.match(/BID=(\d+)/i)?.[1] ?? null);

  // 2) Linhas de deputados.
  // Cada linha tem um <a ...hplDeputado...>Nome</a> seguido (no mesmo bloco) de
  // lblGP, lblPresenca e (opcional) lblMotivo. Iteramos por âncoras hplDeputado
  // e, para cada uma, lemos a "janela" de HTML até à próxima âncora (ou fim).
  const anchorRe =
    /<a\b[^>]*id="[^"]*hplDeputado[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;

  const anchors: { index: number; nameHtml: string; full: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(html)) !== null) {
    anchors.push({ index: m.index, nameHtml: m[1], full: m[0] });
  }
  if (anchors.length === 0) return [];

  const rows: AttendanceRow[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < anchors.length; i++) {
    const a = anchors[i];
    const windowEnd = i + 1 < anchors.length ? anchors[i + 1].index : html.length;
    const block = html.slice(a.index, windowEnd);

    const deputyName = stripTags(a.nameHtml);

    // BID do deputado, do href da âncora.
    const depIdM = a.full.match(/Biografia\.aspx\?BID=(\d+)/i);
    const deputyId = depIdM ? depIdM[1] : null;

    // Partido (lblGP).
    const gpM = block.match(/id="[^"]*lblGP[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const party = gpM ? stripTags(gpM[1]) : null;

    // Estado (lblPresenca).
    const presM = block.match(/id="[^"]*lblPresenca[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const rawStatus = presM ? stripTags(presM[1]) : null;
    const status = normalizeStatus(rawStatus);

    // Motivo (lblMotivo) — frequentemente vazio.
    const motM = block.match(/id="[^"]*lblMotivo[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const reason = motM ? stripTags(motM[1]) : null;

    // Precisamos de pelo menos um nome para registar a linha.
    if (!deputyName) continue;

    // id determinístico: legislatura : sessão : (deputyId | slug(nome)).
    const depKey = deputyId ?? slug(deputyName);
    const base = `parl-presenca:${legislatura ?? "?"}:${sessionId ?? sessionDate ?? "?"}:${depKey}`;
    let id = base;
    if (seen.has(id)) {
      let n = 2;
      while (seen.has(`${id}#${n}`)) n++;
      id = `${id}#${n}`;
    }
    seen.add(id);

    rows.push({
      id,
      legislatura: legislatura ?? null,
      sessionDate: sessionDate ?? null,
      sessionId: sessionId ?? null,
      sessionType: sessionType ?? null,
      deputyId,
      deputyName,
      party,
      status,
      reason,
      raw: {
        source: "parlamento.pt/DetalheReuniaoPlenaria",
        session_title: titleText,
        deputy_id: deputyId,
        deputy_name: deputyName,
        party,
        status_raw: rawStatus,
        reason,
      },
    });
  }

  return rows;
}
