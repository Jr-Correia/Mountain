/**
 * Parser PURO (sem IO, sem BD) para a página de resultados do IFAP
 * "Pagamentos efetuados aos beneficiários do FEAGA e do FEADER".
 *
 * Fonte:  https://apj13.ifap.pt/idigital.consultarFundos/pub/procurar.xhtml
 *         Aplicação JSF/PrimeFaces 12.0. O POST de pesquisa (multipart) devolve
 *         o HTML completo com uma `<table class="table table-bordered">` paginada
 *         (100 registos por página).
 *
 * ⚠️ RETENÇÃO ~2 ANOS: na captura só os exercícios 2024 e 2025 estão disponíveis.
 *
 * Estrutura de cada linha de dados (<tbody>):
 *   <tr>
 *     <td>2024</td>                                   ← Exercício
 *     <td>ABEL DE CASTRO RIBEIRO</td>                 ← Denominação (beneficiário)
 *     <td></td>                                       ← Nome do Grupo de Empresas
 *     <td></td>                                       ← NIF do Grupo de Empresas
 *     <td><h4>01 04</h4>AVEIRO/AROUCA</td>            ← Distrito(01)+Concelho(04) / nomes
 *     <td>4540</td>                                   ← Código Postal
 *     <td><span ...><h4>I.1</h4> Apoio ao rendimento...</span></td>  ← Medida (código+descrição)
 *     <td>837,23</td>                                 ← Montante FEAGA (€)
 *     <td>0,00</td>                                   ← Montante FEADER (€)
 *     <td>0,00</td>                                   ← Montante Cofinanciado (€)
 *     <td>0,00</td>                                   ← Montante FEADER e Cofinanciado (€)
 *     <td>837,23</td>                                 ← Montante (€) total
 *   </tr>
 *
 * As linhas <tr class="info"> com medida <h4>Total</h4> são SUBTOTAIS por
 * beneficiário e são ignoradas (não representam pagamentos individuais).
 *
 * Sem resultados: o servidor devolve a mensagem
 *   "Não foram encontrados quaisquer dados que satisfaçam este critério."
 *
 * 100% puro — importa apenas o parseNum (também puro) e o tipo EuGrant.
 */

import { parseNum } from "../../utils/parse-num";
import type { EuGrant } from "../../repo/eu-grants";

/** Uma linha de pagamento normalizada (intermédio, antes do mapeamento a EuGrant). */
export interface IfapRow {
  exercicio: number | null;       // ano do exercício (ex.: 2024)
  beneficiario: string | null;    // denominação do beneficiário
  nomeGrupo: string | null;       // nome do grupo de empresas (raro)
  nif: string | null;             // NIF do grupo (9 dígitos) ou null
  distritoCodigo: string | null;  // "01"
  distrito: string | null;        // "AVEIRO"
  concelhoCodigo: string | null;  // "04"
  concelho: string | null;        // "AROUCA"
  codigoPostal: string | null;    // "4540"
  medidaCodigo: string | null;    // "I.1" / "VI.18"
  medida: string | null;          // descrição completa da medida
  montanteFeaga: number | null;
  montanteFeader: number | null;
  montanteCofinanciado: number | null;
  montanteFeaderCofin: number | null;
  montante: number | null;        // montante total da linha
}

// Nota: a string "Não foram encontrados quaisquer dados..." está SEMPRE presente
// no HTML (dentro de um alert() do template JSF), por isso NÃO serve de marcador.
// O sinal fiável de "sem resultados" é a AUSÊNCIA da tabela `table-bordered`
// (a página sem dados não a inclui de todo).

// ── utilitários de texto ─────────────────────────────────────────────────────

/** Remove tags HTML, descodifica entidades comuns e normaliza espaços. */
function stripTags(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&aacute;/gi, "á")
    .replace(/&ordm;/gi, "º")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parse de montante em formato PT ("1.312,17" → 1312.17; "837,23" → 837.23).
 * Remove pontos de milhar antes de delegar no parseNum (que troca "," por ".").
 */
function parseMontante(cell: string): number | null {
  const txt = stripTags(cell);
  if (txt === "") return null;
  // remove separador de milhares (ponto) mantendo a vírgula decimal
  const normalized = txt.replace(/\.(?=\d{3}(\D|$))/g, "");
  return parseNum(normalized);
}

/** Extrai o conteúdo de <h4>…</h4> da célula (código de distrito/medida). */
function extractH4(cell: string): string | null {
  const m = cell.match(/<h4>([\s\S]*?)<\/h4>/i);
  return m ? stripTags(m[1]) : null;
}

/** Texto da célula DEPOIS do </h4> (a descrição, sem o cabeçalho h4). */
function textAfterH4(cell: string): string {
  const afterH4 = cell.replace(/[\s\S]*?<\/h4>/i, "");
  return stripTags(afterH4);
}

// ── extração da tabela de resultados ─────────────────────────────────────────

/**
 * Isola o HTML do <tbody> da tabela de resultados (`table table-bordered`).
 * Devolve null se a tabela não existir.
 */
function extractResultsTbody(html: string): string | null {
  // Apanha a primeira tabela com a classe table-bordered (a grid de resultados).
  const tableM = html.match(
    /<table[^>]*class="[^"]*table-bordered[^"]*"[^>]*>([\s\S]*?)<\/table>/i,
  );
  if (!tableM) return null;
  const tbodyM = tableM[1].match(/<tbody>([\s\S]*?)<\/tbody>/i);
  return tbodyM ? tbodyM[1] : null;
}

/** Divide um <tbody> nas suas <tr> de dados, preservando o atributo class. */
function splitRows(tbody: string): string[] {
  // cada elemento começa em <tr...> e vai até ao próximo <tr ou fim
  const frags = tbody.split(/(?=<tr\b)/i).filter((f) => /<tr\b/i.test(f));
  return frags;
}

/** Extrai as células <td>…</td> de uma linha. */
function extractCells(rowHtml: string): string[] {
  const cells: string[] = [];
  const re = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rowHtml)) !== null) cells.push(m[1]);
  return cells;
}

// ── parser principal ─────────────────────────────────────────────────────────

/**
 * Converte o HTML da página de resultados num array de IfapRow.
 * Ignora linhas de subtotal ("Total") e devolve [] quando não há dados.
 */
export function parseIfap(html: string): IfapRow[] {
  if (!html) return [];

  const tbody = extractResultsTbody(html);
  if (!tbody) return [];

  const out: IfapRow[] = [];

  for (const rowHtml of splitRows(tbody)) {
    const cells = extractCells(rowHtml);
    // 12 colunas esperadas; aceita >= 12 por robustez
    if (cells.length < 12) continue;

    const exercicioTxt = stripTags(cells[0]);
    const exercicio = /^\d{4}$/.test(exercicioTxt) ? Number(exercicioTxt) : null;
    if (exercicio == null) continue; // cabeçalhos / linhas estranhas

    const beneficiario = stripTags(cells[1]) || null;
    const nomeGrupo = stripTags(cells[2]) || null;
    const nifRaw = stripTags(cells[3]).replace(/\D/g, "");
    const nif = nifRaw.length === 9 ? nifRaw : null;

    // Distrito e Concelho: <h4>01 04</h4>AVEIRO/AROUCA
    const drCodes = (extractH4(cells[4]) ?? "").split(/\s+/).filter(Boolean);
    const distritoCodigo = drCodes[0] ?? null;
    const concelhoCodigo = drCodes[1] ?? null;
    const drNames = textAfterH4(cells[4]).split("/");
    const distrito = (drNames[0] ?? "").trim() || null;
    const concelho = (drNames[1] ?? "").trim() || null;

    const codigoPostal = stripTags(cells[5]) || null;

    // Medida: <h4>I.1</h4> descrição
    const medidaCodigo = extractH4(cells[6]);
    const medida = textAfterH4(cells[6]) || null;

    // Subtotais: medida "Total" → ignorar.
    if (medidaCodigo && medidaCodigo.toLowerCase() === "total") continue;

    out.push({
      exercicio,
      beneficiario,
      nomeGrupo,
      nif,
      distritoCodigo,
      distrito,
      concelhoCodigo,
      concelho,
      codigoPostal,
      medidaCodigo,
      medida,
      montanteFeaga: parseMontante(cells[7]),
      montanteFeader: parseMontante(cells[8]),
      montanteCofinanciado: parseMontante(cells[9]),
      montanteFeaderCofin: parseMontante(cells[10]),
      montante: parseMontante(cells[11]),
    });
  }

  return out;
}

/**
 * Extrai o total de resultados reportado pela aplicação
 * ("A mostrar os registos 1 .. 100 de um total de 20.974") → 20974.
 * Devolve null se o texto não existir.
 */
export function parseIfapTotal(html: string): number | null {
  const m = html.match(/de um total de\s*([\d.\s]+)/i);
  if (!m) return null;
  const digits = m[1].replace(/[.\s]/g, "");
  const n = Number(digits);
  return Number.isFinite(n) && digits !== "" ? n : null;
}

// ── mapeamento IfapRow → EuGrant ─────────────────────────────────────────────

/**
 * Constrói um id estável e determinístico para uma linha IFAP.
 * Não há identificador único na fonte (sem NIF individual), por isso usamos um
 * hash djb2 de programme|nif-ou-nome|município|medida|ano — o mesmo critério
 * pedido no spec. Determinístico: mesma entrada → mesmo id.
 */
function buildIfapId(
  programme: string,
  nifOrName: string,
  municipality: string,
  medida: string,
  year: string,
): string {
  const key = [programme, nifOrName, municipality, medida, year].join("|");
  let h = 5381;
  for (let i = 0; i < key.length; i++) {
    h = (Math.imul(33, h) ^ key.charCodeAt(i)) >>> 0;
  }
  return `ifap:${h.toString(16).padStart(8, "0")}`;
}

/**
 * Mapeia uma IfapRow para um EuGrant (reutiliza a tabela `eu_grants`).
 *
 * Programa: cada pagamento pode ter componente FEAGA e/ou FEADER. Atribuímos
 *   programme/fund pela componente dominante:
 *     - FEAGA > 0  e FEADER == 0 → programme "PAC-FEAGA", fund "FEAGA"
 *     - FEADER > 0 e FEAGA == 0  → programme "PAC-FEADER", fund "FEADER"
 *     - ambos > 0                → programme "PAC-FEAGA-FEADER", fund "FEAGA+FEADER"
 *   (o detalhe das 5 componentes fica preservado em `raw`).
 *
 * approved_amount = montante total da linha (Montante (€)).
 * region          = distrito.
 * operation_title = medida (código + descrição).
 */
export function mapIfapRowToGrant(row: IfapRow): EuGrant {
  const feaga = row.montanteFeaga ?? 0;
  const feader = row.montanteFeader ?? 0;

  let programme: string;
  let fund: string;
  if (feaga > 0 && feader > 0) {
    programme = "PAC-FEAGA-FEADER";
    fund = "FEAGA+FEADER";
  } else if (feader > 0) {
    programme = "PAC-FEADER";
    fund = "FEADER";
  } else {
    // default (inclui o caso ambos==0): FEAGA é o pilar de pagamentos diretos
    programme = "PAC-FEAGA";
    fund = "FEAGA";
  }

  const municipality = row.concelho ?? "";
  const medidaTitle = [row.medidaCodigo, row.medida].filter(Boolean).join(" — ") || null;
  const year = row.exercicio != null ? String(row.exercicio) : "";
  const nifOrName = row.nif ?? row.beneficiario ?? "";

  return {
    id: buildIfapId(programme, nifOrName, municipality, row.medidaCodigo ?? "", year),
    programme,
    fund,
    beneficiaryName: row.beneficiario,
    beneficiaryNif: row.nif,
    operationTitle: medidaTitle,
    approvedAmount: row.montante,
    paidAmount: row.montante, // pagamentos EFETUADOS: aprovado == pago
    municipality: municipality || null,
    region: row.distrito,
    startDate: null,
    endDate: null,
    status: "pago",
    url: "https://apj13.ifap.pt/idigital.consultarFundos/pub/procurar.xhtml",
    raw: {
      source: "ifap",
      exercicio: row.exercicio,
      beneficiario: row.beneficiario,
      nomeGrupo: row.nomeGrupo,
      nif: row.nif,
      distritoCodigo: row.distritoCodigo,
      distrito: row.distrito,
      concelhoCodigo: row.concelhoCodigo,
      concelho: row.concelho,
      codigoPostal: row.codigoPostal,
      medidaCodigo: row.medidaCodigo,
      medida: row.medida,
      montanteFeaga: row.montanteFeaga,
      montanteFeader: row.montanteFeader,
      montanteCofinanciado: row.montanteCofinanciado,
      montanteFeaderCofin: row.montanteFeaderCofin,
      montante: row.montante,
    },
  };
}
