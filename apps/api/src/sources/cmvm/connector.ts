/**
 * Conector CMVM — Portal do Investidor / SDI.
 *
 * Foco (por ordem de prioridade da task): a lista de entidades NÃO autorizadas
 * (alertas de fraude) — categoria 'nao-autorizado'. É a menor e a de maior valor.
 * Cobre dois layouts REAIS (recon live 2026-06-05):
 *   - Alertas CMVM            → cards GCCardLayout  (investidor.cmvm.pt/PInvestidor/Content?Input=<hashCMVM>)
 *   - Alertas outras autorid. → tabela paginada     (investidor.cmvm.pt/PInvestidor/Content?Input=<hashOutras>)
 *
 * ⚠️  LIMITAÇÃO DE ACESSO (documentada — gap operacional):
 *  O Portal do Investidor (e o www.cmvm.pt) são SPAs OutSystems React. As listas
 *  NÃO existem no HTML servido por um GET simples (o GET devolve apenas o shell
 *  React de ~6 KB com <div id="reactContainer">). Os dados vêm de um POST a
 *  `screenservices/.../DataActionGetContent`, protegido por handshake OutSystems
 *  (X-CSRFToken + login anónimo via cookie + moduleVersion/apiVersion tokenizados).
 *  Replicar esse POST server-side devolve HTTP 403 "Invalid Login" sem um browser
 *  real que corra o bootstrap. As fichas SDI (web3.cmvm.pt/sdi/.../ficha_*.cfm)
 *  usam um `num_ent` ENCRIPTADO no URL → acesso direto 403/404.
 *
 *  Estratégia (igual ao padrão atos-societarios / MJAS_RECAPTCHA_TOKEN):
 *   - O conector PARSEIA + ARQUIVA + faz UPSERT de HTML já renderizado fornecido por:
 *       a) CMVM_ALERTAS_CMVM_HTML / CMVM_ALERTAS_OUTRAS_HTML  (path para ficheiro), ou
 *       b) opts.alertasCmvmHtml / opts.alertasOutrasHtml      (string injetada por um
 *          orquestrador com browser headless), ou
 *       c) um GET live tolerante (que, sem browser, devolve 0 linhas — sem erro).
 *  Assim a lógica de ingestão fica completa e testável; basta ligar uma fonte de HTML
 *  renderizado (Playwright/Claude-in-Chrome) para correr a 100%.
 */

import { readFile } from "node:fs/promises";
import { archiveRaw } from "../../repo/source-files";
import { upsertRegulatedEntities } from "../../repo/regulated-entities";
import type { RegulatedEntity } from "../../repo/regulated-entities";
import {
  parseCmvmAlertasCmvm,
  parseCmvmAlertasOutrasAutoridades,
  type ParsedRegulatedEntity,
} from "./parse";

const SOURCE = "CMVM";

// URLs das listas (Portal do Investidor). Os `Input` são hashes opacos estáveis
// observados no recon; podem mudar — daí o suporte a override por env.
export const ALERTAS_CMVM_URL =
  process.env.CMVM_ALERTAS_CMVM_URL ??
  "https://investidor.cmvm.pt/PInvestidor/Content?Input=4153BA2B06FEB8B26CC1948BECA407989D789DB104259E8C09D7ECEB7901D0CB";
export const ALERTAS_OUTRAS_URL =
  process.env.CMVM_ALERTAS_OUTRAS_URL ??
  "https://investidor.cmvm.pt/PInvestidor/Content?Input=E437E5BA5329F08A31270A03409DAD3A59F5C0DAA476F0D7F8CF2ECCD33F6FB2";

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

const TIMEOUT_MS = 30_000;
const DELAY_MS = 1500;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Converte o tipo do parser (sem repo) no tipo do repo (idênticos por estrutura). */
function toRepo(rows: ParsedRegulatedEntity[]): RegulatedEntity[] {
  return rows as unknown as RegulatedEntity[];
}

/**
 * Obtém o HTML renderizado de uma lista, por esta ordem:
 *  1. string injetada (injectedHtml) — caminho do browser headless
 *  2. ficheiro apontado por envFile (var de ambiente com path)
 *  3. GET live tolerante (sem browser → shell React, 0 linhas)
 */
async function resolveHtml(
  url: string,
  injectedHtml: string | undefined,
  envFile: string | undefined,
): Promise<{ html: string | null; from: string }> {
  if (injectedHtml && injectedHtml.trim().length > 0) {
    return { html: injectedHtml, from: "injected" };
  }
  if (envFile) {
    try {
      const html = await readFile(envFile, "utf-8");
      if (html && html.length > 0) return { html, from: `file:${envFile}` };
    } catch (e) {
      console.warn(`[cmvm] falha a ler ${envFile}:`, (e as any)?.message ?? e);
    }
  }
  // GET live (tolerante)
  try {
    const res = await fetch(url, {
      headers: DEFAULT_HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`[cmvm] GET ${url} → HTTP ${res.status}`);
      return { html: null, from: "http-error" };
    }
    const html = await res.text();
    return { html, from: "http" };
  } catch (e) {
    console.warn(`[cmvm] GET ${url} falhou:`, (e as any)?.message ?? e);
    return { html: null, from: "http-fail" };
  }
}

async function archive(fileName: string, url: string, html: string, meta: Record<string, unknown>) {
  try {
    await archiveRaw(
      { source: SOURCE, kind: "html", fileName, url, meta: { ...meta, fetched_at: new Date().toISOString() } },
      Buffer.from(html, "utf-8"),
    );
  } catch (e) {
    console.warn(`[cmvm] falha a arquivar ${fileName}:`, (e as any)?.message ?? e);
  }
}

export interface IngestCmvmOptions {
  /** HTML renderizado da lista de alertas CMVM (cards). */
  alertasCmvmHtml?: string;
  /** HTML renderizado da lista de alertas de outras autoridades (tabela). */
  alertasOutrasHtml?: string;
}

export interface IngestCmvmResult {
  regulatedEntities: number;
  alertasCmvm: number;
  alertasOutras: number;
  notes: string[];
}

/**
 * Ingestão principal CMVM. Constrói a lista de entidades não autorizadas
 * (categoria 'nao-autorizado') a partir das duas listas de alertas e faz upsert
 * em regulated_entities. Tolerante: nunca lança; reporta o que conseguiu.
 */
export async function ingestCmvm(opts: IngestCmvmOptions = {}): Promise<IngestCmvmResult> {
  const notes: string[] = [];
  const all: ParsedRegulatedEntity[] = [];
  let alertasCmvm = 0;
  let alertasOutras = 0;

  // ── 1. Alertas CMVM (cards) — PRIORIDADE 1: menor e mais valiosa ─────────────
  try {
    const { html, from } = await resolveHtml(
      ALERTAS_CMVM_URL,
      opts.alertasCmvmHtml,
      process.env.CMVM_ALERTAS_CMVM_HTML,
    );
    if (html) {
      await archive("alertas-cmvm.html", ALERTAS_CMVM_URL, html, { list: "alertas-cmvm", from });
      const rows = parseCmvmAlertasCmvm(html);
      alertasCmvm = rows.length;
      all.push(...rows);
      notes.push(`alertas-cmvm: ${rows.length} (fonte=${from})`);
      if (rows.length === 0 && from === "http") {
        notes.push("alertas-cmvm: 0 linhas — GET devolveu shell SPA (precisa de browser headless para renderizar)");
      }
    } else {
      notes.push("alertas-cmvm: sem HTML");
    }
  } catch (e) {
    notes.push(`alertas-cmvm erro: ${(e as any)?.message ?? e}`);
  }

  await sleep(DELAY_MS);

  // ── 2. Alertas de outras autoridades (tabela) ───────────────────────────────
  try {
    const { html, from } = await resolveHtml(
      ALERTAS_OUTRAS_URL,
      opts.alertasOutrasHtml,
      process.env.CMVM_ALERTAS_OUTRAS_HTML,
    );
    if (html) {
      await archive("alertas-outras-autoridades.html", ALERTAS_OUTRAS_URL, html, { list: "alertas-outras", from });
      const rows = parseCmvmAlertasOutrasAutoridades(html);
      alertasOutras = rows.length;
      all.push(...rows);
      notes.push(`alertas-outras: ${rows.length} (fonte=${from})`);
      if (rows.length === 0 && from === "http") {
        notes.push("alertas-outras: 0 linhas — GET devolveu shell SPA (precisa de browser headless para renderizar)");
      }
    } else {
      notes.push("alertas-outras: sem HTML");
    }
  } catch (e) {
    notes.push(`alertas-outras erro: ${(e as any)?.message ?? e}`);
  }

  // ── 3. Upsert ───────────────────────────────────────────────────────────────
  let regulatedEntities = 0;
  if (all.length > 0) {
    try {
      regulatedEntities = await upsertRegulatedEntities(toRepo(all));
      console.log(`[cmvm] ${regulatedEntities} entidades reguladas inseridas/actualizadas`);
    } catch (e) {
      notes.push(`upsert erro: ${(e as any)?.message ?? e}`);
    }
  } else {
    console.warn("[cmvm] 0 entidades — sem HTML renderizado disponível (ver gap operacional no header do connector)");
  }

  return { regulatedEntities, alertasCmvm, alertasOutras, notes };
}
