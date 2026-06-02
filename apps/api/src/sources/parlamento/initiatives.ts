// Conector + parser para iniciativas legislativas da Assembleia da República (AR).
// Fonte: dados abertos AR — https://www.parlamento.pt/Cidadania/Paginas/DAtr_IniciativasLegislativas.aspx
// [verificar] — a estrutura JSON muda por legislatura; o parser é defensivo.

export interface ParliamentInitiative {
  id: string;           // legislatura+tipo+número (estável)
  legislature: string | null;
  number: string | null;
  type: string | null;
  title: string;
  authorParty: string | null;
  authors: string[];
  submittedAt: string | null; // YYYY-MM-DD ou null
  status: string | null;
  url: string | null;
  raw: unknown;
}

// URLs candidatos para o feed JSON de iniciativas da AR, por ordem de preferência.
// A AR publica por legislatura e os paths mudam — tentamos por ordem até um ter sucesso.
// [verificar] — atualizar o path quando a AR publicar a XVI/XVII legislatura.
const AR_INITIATIVES_URLS = [
  // XVI legislatura — endpoint primário (webutils doc.txt com path base64)
  "https://app.parlamento.pt/webutils/docs/doc.txt?path=6148523063484d364c793968624778764c6d706f62693976636d63764e5467774c6a424764585a6c636e4e6f4c6d6476645778774d4445305654496756306c554c6a426b6232385479514e4441304e5451315a444d354e6a677a4d6a59314e7a417a4f43357159585a6f595445324c6e42755977253344253344&fich=IniciativasXVI.json&Inline=true",
  // XVI legislatura — path alternativo documentado na página DAtr
  "https://app.parlamento.pt/webutils/docs/doc.txt?path=6148523063484d364c793968624778764c6d706f62693976636d63764e5467774c6a424764585a6c636e4e6f4c6d6476645778774d44457856304976556d397664484d764d4441784e6c59744d6a4a524d43356b6232395479514e4441314e5445794d7a6b794d4449784e6a45774d4451774d6a59754d6d5177253344253344&fich=IniciativasXVI.json&Inline=true",
  // XV legislatura — fallback caso a XVI ainda não esteja disponível
  "https://app.parlamento.pt/webutils/docs/doc.txt?path=6148523063484d364c793968624778764c6d706f62693976636d63764e5467774c6a424764585a6c636e4e6f4c6d6476645778774d4445345644497656306c554c6a426b6232385479514e4441304e5445324d7a677a4e7a55354e7a6b784d7a41344e7a4575596d5577253344253344&fich=IniciativasXV.json&Inline=true",
];

/** Parser PURO — sem efeitos colaterais, testável sem rede nem DB. */
export function parseInitiatives(json: unknown): ParliamentInitiative[] {
  if (json == null) return [];

  // A AR devolve vários envelopes dependendo do ano/legislatura.
  // Tentamos vários caminhos para encontrar o array de iniciativas.
  const candidates = extractCandidates(json);

  const results: ParliamentInitiative[] = [];
  for (const item of candidates) {
    const parsed = parseItem(item);
    if (parsed) results.push(parsed);
  }
  return results;
}

/**
 * Tenta extrair um array de objetos de iniciativa a partir de várias
 * formas conhecidas do JSON da AR.
 */
function extractCandidates(json: unknown): unknown[] {
  if (Array.isArray(json)) return json;

  if (typeof json !== "object" || json === null) return [];

  const obj = json as Record<string, unknown>;

  // Forma 1: { IniciativasAprovadas: { Iniciativa: [...] } }
  const ia = obj["IniciativasAprovadas"];
  if (ia && typeof ia === "object") {
    const inner = (ia as Record<string, unknown>)["Iniciativa"];
    if (Array.isArray(inner)) return inner;
    if (inner && typeof inner === "object") return [inner];
  }

  // Forma 2: { ArrayOfPt_gov_ar_objectos_iniciativas_InitiativaSearch: { pt_gov_ar_objectos_iniciativas_InitiativaSearch: [...] } }
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const inner = (val as Record<string, unknown>)[Object.keys(val as object)[0]];
      if (Array.isArray(inner)) return inner;
    }
  }

  // Forma 3: { Iniciativa: [...] } direto
  const ini = obj["Iniciativa"];
  if (Array.isArray(ini)) return ini;
  if (ini && typeof ini === "object") return [ini];

  // Forma 4: objeto com lista numa chave que contenha "niciativ" (case-insensitive)
  for (const key of Object.keys(obj)) {
    if (/niciativ/i.test(key)) {
      const val = obj[key];
      if (Array.isArray(val)) return val;
    }
  }

  return [];
}

function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

/** Tenta converter várias formas de data para YYYY-MM-DD. */
function parseDate(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  // Formato português DD-MM-YYYY ou DD/MM/YYYY
  const ptFull = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (ptFull) return `${ptFull[3]}-${ptFull[2]}-${ptFull[1]}`;
  // Formato ISO
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  // Só ano (ex. "DataInicioleg": "2022")
  const year = s.match(/^(\d{4})$/);
  if (year) return `${year[1]}-01-01`;
  return null;
}

function parseItem(item: unknown): ParliamentInitiative | null {
  if (!item || typeof item !== "object") return null;
  const r = item as Record<string, unknown>;

  // Campos de identificação
  const legislature = str(r["IniLeg"] ?? r["Legislatura"] ?? r["legislature"]);
  const number = str(r["IniNr"] ?? r["NrIniciativa"] ?? r["number"]);
  const typeName = str(r["IniDescTipo"] ?? r["TipoDesc"] ?? r["IniTipo"] ?? r["type"]);
  const title = str(r["IniTitulo"] ?? r["Titulo"] ?? r["title"]) ?? "(sem título)";

  // Data de entrada/submissão
  const submittedAt = parseDate(
    r["DataInicioleg"] ?? r["DataEntrada"] ?? r["IniDataAp"] ?? r["submitted_at"],
  );

  // Estado
  const status = str(r["IniSituacao"] ?? r["Situacao"] ?? r["status"]);

  // URL da iniciativa na AR
  const url = str(r["IniLinkTexto"] ?? r["LinkTexto"] ?? r["url"]);

  // Autor / grupo parlamentar
  let authorParty: string | null = null;
  const authors: string[] = [];

  // Grupo parlamentar autor — pode ser string ou objeto ou array
  const gpRaw = r["IniAutorGruposParlamentares"] ?? r["GrupoParlamentar"] ?? r["AutorGrupo"];
  if (gpRaw) {
    if (typeof gpRaw === "string") {
      authorParty = gpRaw.trim() || null;
    } else if (typeof gpRaw === "object") {
      // { GP: "PS" } ou { pt_gov_ar_objectos_autoresGP: { GP: "PS" } } ou array
      const flat = flattenGP(gpRaw);
      if (flat.length > 0) {
        authorParty = flat[0];
        authors.push(...flat);
      }
    }
  }

  // Autores individuais (Deputados)
  const depRaw = r["IniAutorDeputados"] ?? r["Deputados"] ?? r["AutorDeputado"];
  if (depRaw) {
    const deps = extractStringList(depRaw, "Nome");
    authors.push(...deps.filter((d) => !authors.includes(d)));
  }

  // Autores governo/outros
  const govRaw = r["IniAutorOutros"] ?? r["AutorGoverno"];
  if (govRaw) {
    const outros = extractStringList(govRaw, "Autor");
    if (outros.length > 0 && !authorParty) authorParty = outros[0];
    authors.push(...outros.filter((o) => !authors.includes(o)));
  }

  // ID estável: legislatura+tipo_abreviado+número
  const tipoAbrev = str(r["IniTipo"] ?? typeName)?.replace(/\s+/g, "_").slice(0, 10) ?? "INI";
  const leg = legislature ?? "XVI";
  const nr = number ?? "0";
  const id = `${leg}-${tipoAbrev}-${nr}`;

  return {
    id,
    legislature,
    number,
    type: typeName,
    title,
    authorParty,
    authors,
    submittedAt,
    status,
    url,
    raw: item,
  };
}

function flattenGP(obj: object): string[] {
  const o = obj as Record<string, unknown>;
  // Array de GPs
  if (Array.isArray(obj)) {
    return (obj as unknown[]).flatMap((el) =>
      typeof el === "string" ? [el] : flattenGP(el as object),
    );
  }
  // { GP: "PS" } ou { sigla: "PS" }
  for (const key of ["GP", "sigla", "Sigla", "Descricao"]) {
    if (typeof o[key] === "string") return [o[key] as string];
  }
  // objeto aninhado: pega no primeiro valor string
  for (const v of Object.values(o)) {
    if (typeof v === "string" && v.trim()) return [v.trim()];
    if (v && typeof v === "object") {
      const r = flattenGP(v as object);
      if (r.length > 0) return r;
    }
  }
  return [];
}

function extractStringList(raw: unknown, nameKey: string): string[] {
  if (!raw) return [];
  if (typeof raw === "string") return raw.trim() ? [raw.trim()] : [];
  if (Array.isArray(raw)) {
    return (raw as unknown[]).flatMap((el) => extractStringList(el, nameKey));
  }
  if (typeof raw === "object") {
    const o = raw as Record<string, unknown>;
    if (typeof o[nameKey] === "string") return [o[nameKey] as string];
    // tenta o primeiro campo string encontrado
    for (const v of Object.values(o)) {
      if (typeof v === "string" && v.trim()) return [v.trim()];
    }
  }
  return [];
}

// ─── Conector HTTP ────────────────────────────────────────────────────────────

/**
 * Descarrega as iniciativas da legislatura mais recente da AR.
 * Best-effort: em caso de falha de rede ou formato inesperado devolve [].
 */
export async function fetchInitiatives(): Promise<ParliamentInitiative[]> {
  for (const url of AR_INITIATIVES_URLS) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Mountain-OSINT/1.0 (anti-corrupcao-pt; github)" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!res.ok) {
        console.warn(`[parlamento] HTTP ${res.status} em ${url.slice(0, 80)}`);
        continue;
      }
      // A AR pode devolver HTML "Recurso Não Encontrado" com status 200 — verificar Content-Type
      const ct = res.headers.get("content-type") ?? "";
      if (ct.includes("text/html")) {
        console.warn(`[parlamento] resposta HTML (recurso não encontrado) em ${url.slice(0, 80)}`);
        continue;
      }
      const json: unknown = await res.json().catch(() => null);
      if (!json) {
        console.warn(`[parlamento] JSON inválido em ${url.slice(0, 80)}`);
        continue;
      }
      const rows = parseInitiatives(json);
      if (rows.length === 0) {
        console.warn(`[parlamento] JSON válido mas 0 iniciativas em ${url.slice(0, 80)}`);
        continue;
      }
      console.log(`[parlamento] ${rows.length} iniciativas extraídas de ${url.slice(0, 80)}`);
      return rows;
    } catch (err) {
      console.warn(`[parlamento] erro em ${url.slice(0, 80)}: ${(err as Error).message}`);
    }
  }
  console.error("[parlamento] todos os URLs falharam — fonte indisponível");
  return [];
}
