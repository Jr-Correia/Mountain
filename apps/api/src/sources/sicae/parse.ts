/**
 * Parser PURO (sem IO) para a página de resultados do SICAE (Consulta.aspx).
 *
 * Fonte:  www.sicae.pt — SICAE (Sistema de Informação da Classificação Portuguesa
 *         de Atividades Económicas). ASP.NET WebForms; POST por NIPC em Consulta.aspx.
 * Input:  HTML da página de resultados (grid ctl00_MainContent_ConsultaDataGrid).
 * Output: { nif, caePrincipal, caeSecundarios[], firma } ou null se sem resultados.
 *
 * Estrutura observada (fixture real, NIPC 500697256 = EDP, S.A.):
 *   <table id="ctl00_MainContent_ConsultaDataGrid" ...>
 *     <tr class="gridHeader"> NIPC | Denominação | CAE Principal | CAEs Secundários | Mais CAE </tr>
 *     <tr>
 *       <td>500697256</td>
 *       <td class="upperFirma"><div title="EDP, S.A.">EDP, S.A.</div></td>
 *       <td><div title="Atividades das sedes sociais">70100</div></td>           ← principal
 *       <td class="centerCae">
 *         <div title="Colónias e campos de férias">55206,</div>                  ← secundários
 *         <div title="Edição de revistas ...">58130</div>
 *         <div title=""></div>                                                   ← vazias ignoradas
 *       </td>
 *       <td>... Mais CAE ...</td>
 *     </tr>
 *   </table>
 *
 * Sem resultados: a célula da firma contém o marcador
 *   "Não existem dados para o critério de pesquisa indicado." e o NIPC é "&nbsp;".
 */

export interface SicaeResult {
  nif: string;
  caePrincipal: string | null;
  caeSecundarios: string[];
  firma: string | null;
}

const NO_RESULTS_MARKER = "não existem dados";

/** Remove tags HTML e normaliza espaços de um fragmento. */
function stripTags(s: string): string {
  return s
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&aacute;/gi, "á")
    .replace(/\s+/g, " ")
    .trim();
}

/** Extrai todos os códigos CAE (5 dígitos) de um fragmento HTML de célula. */
function extractCaeCodes(cellHtml: string): string[] {
  const codes: string[] = [];
  const seen = new Set<string>();
  // Os códigos surgem como texto solto dentro de <div>…</div>; capturamos
  // sequências de exatamente 5 dígitos (formato CAE Rev.4), ignorando o resto.
  const re = /\b(\d{5})\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cellHtml)) !== null) {
    const code = m[1];
    if (!seen.has(code)) {
      seen.add(code);
      codes.push(code);
    }
  }
  return codes;
}

/**
 * Extrai o conteúdo da grid de resultados (ctl00_MainContent_ConsultaDataGrid).
 * Devolve a lista de células <td>…</td> da primeira linha de DADOS (não-header).
 */
function extractDataRowCells(html: string): string[] | null {
  const gridM = html.match(
    /id="ctl00_MainContent_ConsultaDataGrid"[^>]*>([\s\S]*?)<\/table>/i,
  );
  if (!gridM) return null;
  const gridHtml = gridM[1];

  // Divide por <tr…> e ignora a linha de cabeçalho (class="gridHeader").
  const rows = gridHtml.split(/<tr\b/i).slice(1); // primeiro elemento é antes do 1º <tr>
  for (const rowFrag of rows) {
    if (/class="gridHeader"/i.test(rowFrag)) continue;
    const cells: string[] = [];
    const cellRe = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
    let m: RegExpExecArray | null;
    while ((m = cellRe.exec(rowFrag)) !== null) cells.push(m[1]);
    if (cells.length >= 4) return cells;
  }
  return null;
}

/**
 * Parser principal. Recebe o HTML da página de resultados e o NIF pesquisado
 * (fallback caso a célula NIPC do resultado venha vazia).
 *
 * @returns SicaeResult ou null se a pesquisa não devolveu dados.
 */
export function parseSicae(html: string, searchedNif?: string): SicaeResult | null {
  const cells = extractDataRowCells(html);
  if (!cells) return null;

  // cells: [NIPC, Firma, CAE Principal, CAEs Secundários, (Mais CAE)]
  const nipcText = stripTags(cells[0] ?? "");
  const firmaText = stripTags(cells[1] ?? "");

  // Sem resultados: marcador na célula da firma.
  if (firmaText.toLowerCase().includes(NO_RESULTS_MARKER)) return null;

  // NIF: preferir o da grid; fallback para o pesquisado.
  const nifFromGrid = nipcText.replace(/\D/g, "");
  const nif = nifFromGrid.length === 9 ? nifFromGrid : (searchedNif ?? "").replace(/\D/g, "");
  if (nif.length !== 9) return null;

  const principalCodes = extractCaeCodes(cells[2] ?? "");
  const secundariosCodes = extractCaeCodes(cells[3] ?? "");

  const caePrincipal = principalCodes[0] ?? null;
  // Secundários: remove qualquer duplicado do principal por segurança.
  const caeSecundarios = secundariosCodes.filter((c) => c !== caePrincipal);

  const firma = firmaText.length > 0 ? firmaText : null;

  // Se não há firma nem qualquer CAE, considera sem resultado útil.
  if (!firma && !caePrincipal && caeSecundarios.length === 0) return null;

  return { nif, caePrincipal, caeSecundarios, firma };
}
