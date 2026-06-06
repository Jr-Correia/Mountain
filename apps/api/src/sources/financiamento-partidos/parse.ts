/**
 * Parser PURO (sem IO, import-free) do "Financiamento dos Partidos"
 * (ECFP / Tribunal Constitucional).
 *
 * Entrada: TEXTO com layout preservado das contas anuais de um partido,
 *          produzido por `pdftotext -layout -enc UTF-8` sobre o PDF
 *          "<n>_CA<ano>_<sigla>_Balanco_DResultados.pdf" (Balanço +
 *          Demonstração de Resultados).
 *
 * Saída:   PartyFinancingRow[] — uma linha por rubrica de financiamento
 *          (receita) do partido nesse ano:
 *            751   Subvenção pública anual         → 'subvencao-publica'
 *                  Subvenções regionais            → 'subvencao-publica'
 *            7531  Donativos                       → 'donativo'
 *            72/7532 Quotas e contribuições filiados → 'contribuicao'
 *            7533  Contribuições candidatos/eleitos → 'contribuicao'
 *                  Angariações de fundos           → 'outro'
 *
 * ⚠️ A fonte é AGREGADA: não há detalhe por doador (a ECFP deixou de divulgar
 *    a identidade dos doadores — decisão CADA + RGPD, abr/2026). donor_name /
 *    donor_nif ficam SEMPRE null. O NIF do partido (linha "Contribuinte: …")
 *    vai para raw.partyNif (não confundir com donor).
 *
 * Robustez: muitos PDFs estão DIGITALIZADOS (sem texto) — esses produzem texto
 * vazio e o parser devolve []. Quando há texto, o layout do OCR é irregular
 * (montantes por vezes em linha separada do rótulo, separadores de milhar
 * inconsistentes). Estratégia conservadora: captura o PRIMEIRO valor em euros
 * VÁLIDO que apareça NA MESMA linha do rótulo; se não houver, amount = null
 * (a rubrica é registada à mesma, com o seu kind).
 */

export interface PartyFinancingRow {
  id: string;
  party: string | null;
  year: number | null;
  kind: string | null; // 'donativo' | 'subvencao-publica' | 'contribuicao' | 'outro'
  donorName: string | null; // sempre null nesta fonte
  donorNif: string | null; // sempre null nesta fonte
  amount: number | null;
  sourceDoc: string | null;
  url: string | null;
  raw: Record<string, unknown>;
}

export interface ParseFinanciamentoOptions {
  party: string | null;
  year: number | null;
  sourceDoc?: string | null;
  url?: string | null;
}

// ── helpers (import-free) ─────────────────────────────────────────────────────

function squish(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** Slug ASCII minimal para ids estáveis. */
function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * Converte um valor monetário PT ("239.777,10", "-10.026,26", "1 234,56") em
 * número. Devolve null se o token não for um euro-amount VÁLIDO.
 *
 * Regra de validade (defensiva contra OCR): a parte decimal tem exatamente 2
 * dígitos após a ÚLTIMA vírgula; os separadores de milhar (antes da vírgula
 * decimal) são pontos ou espaços. Rejeita formas como "63,541,28" (vírgula
 * usada como milhar — OCR partido) e qualquer coisa sem vírgula decimal.
 */
function parseEuro(token: string): number | null {
  const t = token.trim();
  // exige vírgula decimal com 2 casas no fim
  const m = t.match(/^-?[\d.\s]+,\d{2}$/);
  if (!m) return null;
  const neg = t.startsWith("-");
  const body = t.replace(/^-/, "");
  const [intPart, decPart] = body.split(",");
  // a parte inteira só pode ter dígitos, pontos ou espaços (milhares)
  if (!/^[\d.\s]+$/.test(intPart)) return null;
  const intDigits = intPart.replace(/[.\s]/g, "");
  if (!/^\d+$/.test(intDigits)) return null;
  const value = Number(`${intDigits}.${decPart}`);
  if (!Number.isFinite(value)) return null;
  return neg ? -value : value;
}

/** Primeiro euro-amount VÁLIDO numa linha (após o rótulo). */
function firstEuroOnLine(line: string): number | null {
  // tokeniza por whitespace e testa cada token
  const tokens = line.split(/\s+/);
  for (const tok of tokens) {
    const v = parseEuro(tok);
    if (v !== null) return v;
  }
  return null;
}

/** NIF do partido a partir de "Contribuinte: 515 540 420" (9 dígitos). */
function extractPartyNif(text: string): string | null {
  const m = text.match(/Contribuinte\s*:?\s*([\d][\d\s]{8,15})/i);
  if (!m) return null;
  const digits = m[1].replace(/\D/g, "");
  return /^\d{9}$/.test(digits) ? digits : null;
}

// ── rubricas de financiamento reconhecidas ───────────────────────────────────
// Cada padrão casa o RÓTULO de uma rubrica de receita do partido. A ordem
// importa: padrões mais específicos primeiro (evita capturas duplicadas).

interface RubricDef {
  re: RegExp;
  kind: "subvencao-publica" | "donativo" | "contribuicao" | "outro";
  key: string; // sufixo estável para o id
}

const RUBRICS: RubricDef[] = [
  { re: /\bSubven[çc][õo]es?\s+regionais\b/i, kind: "subvencao-publica", key: "subv-regionais" },
  { re: /\bSubven[çc][ãa]o\s+p[úu]blica\s+anual\b/i, kind: "subvencao-publica", key: "subv-anual" },
  { re: /\bSubven[çc][ãa]o\s+campanha\s+eleitoral\b/i, kind: "subvencao-publica", key: "subv-campanha" },
  { re: /\bDonativos\b/i, kind: "donativo", key: "donativos" },
  { re: /\bQuotas\b.*\bcontribui[çc][õo]es\b/i, kind: "contribuicao", key: "quotas" },
  { re: /\bContribui[çc][õo]es\s+de\s+candidatos\b/i, kind: "contribuicao", key: "contrib-candidatos" },
  { re: /\bAngaria[çc][õo]es\s+de\s+fundos\b/i, kind: "outro", key: "angariacoes" },
];

/**
 * Parser principal. Varre o texto linha-a-linha; para cada rubrica conhecida
 * encontrada, regista UMA linha (a primeira ocorrência de cada key — as contas
 * podem repetir blocos Balanço/DR várias vezes no mesmo PDF).
 */
export function parseFinanciamentoPartidos(
  text: string,
  opts: ParseFinanciamentoOptions,
): PartyFinancingRow[] {
  if (!text || !text.trim()) return [];

  const partyNif = extractPartyNif(text);
  const lines = text.split(/\r?\n/);
  // Uma linha por rubrica (key). As contas repetem blocos Balanço/DR várias
  // vezes; mantemos a MELHOR ocorrência: preferimos aquela que traz montante
  // inline (o OCR por vezes separa rótulo e valor noutras ocorrências).
  const byKey = new Map<string, PartyFinancingRow>();

  const partySlug = slug(opts.party ?? "na") || "na";
  const yearStr = opts.year != null ? String(opts.year) : "na";

  for (const rawLine of lines) {
    const line = rawLine.replace(/ /g, " ");
    if (!squish(line)) continue;

    for (const rub of RUBRICS) {
      if (!rub.re.test(line)) continue;

      const amount = firstEuroOnLine(line);
      const existing = byKey.get(rub.key);
      // já temos ocorrência COM montante → não a substituímos
      if (existing && existing.amount !== null) break;
      // já temos ocorrência e esta não acrescenta montante → mantém a 1ª
      if (existing && amount === null) break;

      const label = squish(line);
      const id = `${partySlug}-${yearStr}-${rub.key}`;
      byKey.set(rub.key, {
        id,
        party: opts.party ?? null,
        year: opts.year ?? null,
        kind: rub.kind,
        donorName: null, // fonte agregada — sem detalhe por doador
        donorNif: null,
        amount,
        sourceDoc: opts.sourceDoc ?? null,
        url: opts.url ?? null,
        raw: {
          label,
          rubricKey: rub.key,
          partyNif,
        },
      });
      break; // uma rubrica por linha
    }
  }

  return [...byKey.values()];
}
