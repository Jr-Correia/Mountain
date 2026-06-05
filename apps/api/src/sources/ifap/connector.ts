/**
 * Conector IFAP — Pagamentos efetuados aos beneficiários do FEAGA e do FEADER.
 *
 * Fonte:  https://apj13.ifap.pt/idigital.consultarFundos/pub/procurar.xhtml
 *         (motor de pesquisa público do IFAP; aplicação JSF/PrimeFaces 12.0).
 *         Página de informação: https://www.ifap.pt/portal/efetuados-feaga-feader
 *
 * ⚠️ RETENÇÃO ~2 ANOS: na recon (2026-06) só os exercícios 2024 e 2025 estavam
 *    disponíveis. Por isso esta ingestão é URGENTE — vetor clássico de
 *    clientelismo/fraude na PAC, complementa o PRR.
 *
 * Fluxo (recon ao vivo, confirmado):
 *  1. GET procurar.xhtml → extrai `javax.faces.ViewState` + cookie JSESSIONID.
 *  2. POST multipart/form-data (enctype do formulário) com o critério
 *     (exercício obrigatório; distrito/concelho/medida opcionais) +
 *     `content:procurar=content:procurar` → 1.ª página (100 registos).
 *  3. archiveRaw (HTML) → parseIfap → mapIfapRowToGrant → buffer.
 *  4. Paginação: enquanto houver "seguinte", faz o postback AJAX
 *     (Faces-Request: partial/ajax) com:
 *        javax.faces.partial.execute=<seguinteId>
 *        javax.faces.partial.render=content
 *        javax.faces.behavior.event=action
 *        javax.faces.source=<seguinteId>
 *     A resposta é <partial-response><update id="content"><![CDATA[ <form…> ]]>
 *     — o CDATA contém o formulário re-renderizado com a nova página + novo
 *     ViewState. parseIfap corre directamente sobre o CDATA.
 *  5. upsertEuGrants em lotes (reutiliza a tabela `eu_grants`).
 *
 * Tolerante: um erro num slice (exercício/distrito) é registado e não interrompe
 * os restantes. AbortSignal.timeout em cada fetch + delay polido entre pedidos.
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertEuGrants, type EuGrant } from "../../repo/eu-grants";
import { parseIfap, parseIfapTotal, mapIfapRowToGrant } from "./parse";

const BASE_URL = "https://apj13.ifap.pt/idigital.consultarFundos/pub/procurar.xhtml";
const SOURCE = "ifap";
const TIMEOUT_MS = 30_000;
const DELAY_MS = 1500;       // pausa polida entre pedidos
const UPSERT_CHUNK = 1000;
const MAX_PAGES_PER_SLICE = 1000; // salvaguarda anti-loop (100k linhas/slice)

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Extrai o valor de javax.faces.ViewState do HTML (ou do CDATA da resposta AJAX). */
function extractViewState(html: string): string {
  const m =
    html.match(/name="javax\.faces\.ViewState"[^>]*value="([^"]*)"/) ??
    html.match(/<update id="j_id1:javax\.faces\.ViewState:0">\s*<!\[CDATA\[([^\]]*)\]\]>/);
  return m ? m[1] : "";
}

/** Cookie de sessão (primeiro par nome=valor do Set-Cookie). */
function sessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie") ?? "";
  return setCookie.split(";")[0] ?? "";
}

/** Id do link "seguinte" (ex.: content:j_idt75:seguinte) ou null se for a última página. */
function extractSeguinteId(html: string): string | null {
  const m = html.match(/id="(content:j_idt\d+:seguinte)"/i);
  return m ? m[1] : null;
}

/** Extrai o conteúdo do CDATA de <update id="content"> na resposta AJAX. */
function extractAjaxContentUpdate(xml: string): string | null {
  const m = xml.match(/<update id="content">\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/update>/i);
  return m ? m[1] : null;
}

export interface IfapSliceCriteria {
  exercicio: number;        // ano (obrigatório)
  distrito?: string;        // código de 2 dígitos (ex.: "01")
  concelho?: string;        // código de 2 dígitos (ex.: "04")
  medida?: string;          // código da medida (ex.: "I.1")
  montanteMinimo?: string;  // filtro de montante (€)
  montanteMaximo?: string;
}

/** Constrói o corpo multipart da pesquisa inicial. */
function buildSearchForm(crit: IfapSliceCriteria, viewState: string): FormData {
  const fd = new FormData();
  fd.append("content", "content");
  fd.append("content:exercicio", String(crit.exercicio));
  fd.append("content:denominacao", "");
  fd.append("content:nomeGrupo", "");
  fd.append("content:nifGrupo", "");
  fd.append("content:distrito", crit.distrito ?? "");
  fd.append("content:concelho", crit.concelho ?? "");
  fd.append("content:medida", crit.medida ?? "");
  fd.append("content:montanteMinimo", crit.montanteMinimo ?? "");
  fd.append("content:montanteMaximo", crit.montanteMaximo ?? "");
  fd.append("content:procurar", "content:procurar");
  fd.append("javax.faces.ViewState", viewState);
  return fd;
}

/** Corpo urlencoded do postback AJAX de "página seguinte". */
function buildNextPageBody(
  crit: IfapSliceCriteria,
  seguinteId: string,
  viewState: string,
): string {
  const p = new URLSearchParams();
  p.set("javax.faces.partial.ajax", "true");
  p.set("javax.faces.source", seguinteId);
  p.set("javax.faces.partial.execute", seguinteId);
  p.set("javax.faces.partial.render", "content");
  p.set("javax.faces.behavior.event", "action");
  p.set("javax.faces.partial.event", "action");
  p.set(seguinteId, seguinteId);
  p.set("content", "content");
  p.set("content:exercicio", String(crit.exercicio));
  p.set("content:denominacao", "");
  p.set("content:nomeGrupo", "");
  p.set("content:nifGrupo", "");
  p.set("content:distrito", crit.distrito ?? "");
  p.set("content:concelho", crit.concelho ?? "");
  p.set("content:medida", crit.medida ?? "");
  p.set("content:montanteMinimo", crit.montanteMinimo ?? "");
  p.set("content:montanteMaximo", crit.montanteMaximo ?? "");
  p.set("javax.faces.ViewState", viewState);
  return p.toString();
}

function sliceLabel(crit: IfapSliceCriteria): string {
  return [
    crit.exercicio,
    crit.distrito ? `dist=${crit.distrito}` : null,
    crit.concelho ? `conc=${crit.concelho}` : null,
    crit.medida ? `med=${crit.medida}` : null,
  ]
    .filter(Boolean)
    .join("/");
}

/**
 * Ingere todas as páginas de um slice (critério de pesquisa).
 * Devolve os grants extraídos. Tolerante: erros são logados, não lançam.
 */
async function ingestSlice(crit: IfapSliceCriteria): Promise<EuGrant[]> {
  const label = sliceLabel(crit);
  const grants: EuGrant[] = [];

  // 1. GET form → ViewState + cookie
  const getRes = await fetch(BASE_URL, {
    headers: DEFAULT_HEADERS,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!getRes.ok) {
    console.warn(`[ifap] ${label}: GET form falhou HTTP ${getRes.status}`);
    return grants;
  }
  const formHtml = await getRes.text();
  let viewState = extractViewState(formHtml);
  const cookie = sessionCookie(getRes);
  if (!viewState) {
    console.warn(`[ifap] ${label}: sem ViewState no formulário — abortar slice`);
    return grants;
  }

  // 2. POST da pesquisa inicial (1.ª página)
  await sleep(DELAY_MS);
  const postRes = await fetch(BASE_URL, {
    method: "POST",
    headers: { ...DEFAULT_HEADERS, Referer: BASE_URL, ...(cookie ? { Cookie: cookie } : {}) },
    body: buildSearchForm(crit, viewState),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!postRes.ok) {
    console.warn(`[ifap] ${label}: POST pesquisa falhou HTTP ${postRes.status}`);
    return grants;
  }
  let pageHtml = await postRes.text();

  const total = parseIfapTotal(pageHtml);
  console.log(`[ifap] ${label}: total reportado = ${total ?? "?"}`);

  let page = 0;
  while (page < MAX_PAGES_PER_SLICE) {
    page++;

    // archiveRaw da página (snapshot máximo)
    await archiveRaw(
      {
        source: SOURCE,
        kind: "html",
        fileName: `${label.replace(/\//g, "_")}-p${page}.html`,
        url: BASE_URL,
        meta: { ...crit, page, total },
      },
      Buffer.from(pageHtml, "utf-8"),
    );

    const rows = parseIfap(pageHtml);
    for (const row of rows) grants.push(mapIfapRowToGrant(row));
    console.log(`[ifap] ${label}: página ${page} → ${rows.length} linhas (acum=${grants.length})`);

    // próximo ViewState para o postback AJAX
    viewState = extractViewState(pageHtml) || viewState;
    const seguinteId = extractSeguinteId(pageHtml);
    if (!seguinteId || rows.length === 0) break; // última página

    // 4. postback AJAX de página seguinte
    await sleep(DELAY_MS);
    const ajaxRes = await fetch(BASE_URL, {
      method: "POST",
      headers: {
        ...DEFAULT_HEADERS,
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        "Faces-Request": "partial/ajax",
        "X-Requested-With": "XMLHttpRequest",
        Referer: BASE_URL,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: buildNextPageBody(crit, seguinteId, viewState),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!ajaxRes.ok) {
      console.warn(`[ifap] ${label}: AJAX página ${page + 1} falhou HTTP ${ajaxRes.status}`);
      break;
    }
    const xml = await ajaxRes.text();
    const content = extractAjaxContentUpdate(xml);
    if (!content) {
      // sem update de conteúdo → não há mais páginas
      break;
    }
    pageHtml = content;
  }

  return grants;
}

export interface IngestIfapOptions {
  /** Exercícios (anos) a percorrer. Default: [ano-1, ano-2] (retenção ~2 anos). */
  years?: number[];
  /** Códigos de distrito (2 dígitos) a percorrer; vazio = pesquisa nacional por ano. */
  distritos?: string[];
  /** Limite de slices a processar (proteção em ambientes de teste). */
  maxSlices?: number;
}

export interface IngestIfapResult {
  grants: number;     // linhas upsertadas em eu_grants
  slices: number;     // slices processados
  pagesSeen: number;  // (informativo) total acumulado de linhas extraídas
}

/**
 * Ingestão principal IFAP FEAGA/FEADER.
 *
 * Por defeito percorre os 2 exercícios mais recentes (retenção da fonte) a
 * nível nacional. Pode-se restringir/expandir via `years` e `distritos`
 * (slicing por distrito reduz o número de páginas por pedido).
 */
export async function ingestIfap(opts: IngestIfapOptions = {}): Promise<IngestIfapResult> {
  const now = new Date().getFullYear();
  const years = opts.years && opts.years.length > 0 ? opts.years : [now - 1, now - 2];
  const distritos = opts.distritos ?? [];

  // Constrói a lista de slices (exercício × distrito, ou só exercício se sem distritos).
  const slices: IfapSliceCriteria[] = [];
  for (const exercicio of years) {
    if (distritos.length === 0) {
      slices.push({ exercicio });
    } else {
      for (const distrito of distritos) slices.push({ exercicio, distrito });
    }
  }
  const limited = opts.maxSlices != null ? slices.slice(0, opts.maxSlices) : slices;

  console.log(`[ifap] a processar ${limited.length} slices (years=${years.join(",")}, distritos=${distritos.length || "todos"})`);

  let totalGrants = 0;
  let pagesSeen = 0;
  const buffer: EuGrant[] = [];

  const flush = async () => {
    if (buffer.length === 0) return;
    const n = await upsertEuGrants(buffer);
    totalGrants += n;
    buffer.length = 0;
  };

  for (const crit of limited) {
    try {
      const grants = await ingestSlice(crit);
      pagesSeen += grants.length;
      for (const g of grants) {
        buffer.push(g);
        if (buffer.length >= UPSERT_CHUNK) await flush();
      }
      await flush(); // descarrega no fim de cada slice
    } catch (err) {
      console.warn(`[ifap] slice ${sliceLabel(crit)} erro:`, (err as any)?.message ?? err);
    }
  }
  await flush();

  console.log(`[ifap] concluído — ${totalGrants} grants upsertados, ${limited.length} slices, ${pagesSeen} linhas vistas`);
  return { grants: totalGrants, slices: limited.length, pagesSeen };
}
