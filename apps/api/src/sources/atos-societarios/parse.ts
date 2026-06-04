/**
 * Parser PURO (sem IO) para publicações de atos societários do IRN/MJ.
 *
 * Fonte:  publicacoes.mj.pt — Publicações de Atos de Registo Comercial
 * Acesso: POST /Pesquisa.aspx (NIF/NIPC) → lista de publicações → detail JSON
 *
 * Input:  array de PublicacaoRaw (cada um corresponde a um registo de publicação
 *         com o texto completo do ato — campo `texto`)
 * Output: CompanyOfficer[] extraindo pessoa, cargo, tipo de ato e datas
 *
 * NOTA sobre cobertura: publicacoes.mj.pt protege a pesquisa com reCAPTCHA v3 +
 * NoBot (AjaxControlToolkit). O parser está completo e funcional; o conector usa
 * o mesmo esquema de fetch mas requer tokens válidos de reCAPTCHA para obter
 * resultados — ver connector.ts para detalhes e estratégia de mitigação.
 *
 * ATENÇÃO: Estes dados são atos societários PÚBLICOS (gerentes/administradores),
 * NÃO o RCBE (beneficiário efetivo — legalmente restrito).
 */

import { createHash } from "node:crypto";
import type { CompanyOfficer } from "../../repo/company-officers";

// ── tipos de input ─────────────────────────────────────────────────────────

export interface PublicacaoRaw {
  publicationId: string;
  publicationDate?: string;  // "DD/MM/YYYY"
  nipc?: string;
  firma?: string;
  url?: string;
  texto: string;             // texto completo do ato (campo principal de extração)
  tipoAto?: string;          // tipo de ato da listagem (pode ser genérico)
  [k: string]: unknown;
}

// ── mapeamento de cargos ──────────────────────────────────────────────────

const ROLE_PATTERNS: Array<{ re: RegExp; role: string }> = [
  { re: /gerente/i,                                   role: "gerente" },
  { re: /administrador(?:a)?\b/i,                     role: "administrador" },
  { re: /presidente(?:\s+do\s+conselho)?/i,           role: "presidente" },
  { re: /vogal(?:\s+do\s+conselho)?/i,                role: "vogal" },
  { re: /diretor(?:a)?\s+geral/i,                     role: "diretor-geral" },
  { re: /procurador(?:a)?\b/i,                        role: "procurador" },
  { re: /liquidatário(?:a)?\b/i,                      role: "liquidatário" },
  { re: /revisor(?:a)?\s+oficial/i,                   role: "revisor-oficial-contas" },
];

// ── mapeamento de tipo de ato ─────────────────────────────────────────────

const ACT_PATTERNS: Array<{ re: RegExp; type: string }> = [
  { re: /nomeação/i,                                  type: "Nomeação" },
  { re: /nomea[çc][aã]o/i,                            type: "Nomeação" },
  { re: /cessa[çc][aã]o/i,                            type: "Cessação" },
  { re: /renúncia/i,                                  type: "Cessação" },
  { re: /altera[çc][aã]o\s+de\s+gerência/i,           type: "Alteração de gerência" },
  { re: /altera[çc][aã]o\s+de\s+administra/i,         type: "Alteração de administração" },
  { re: /altera[çc][aã]o/i,                           type: "Alteração" },
  { re: /constitu[iíi][çc][aã]o/i,                    type: "Constituição" },
  { re: /dissolução/i,                                 type: "Dissolução" },
  { re: /fusão/i,                                      type: "Fusão" },
];

// ── utilitários ─────────────────────────────────────────────────────────────

/** Normaliza NIF: extrai 9 dígitos ou devolve null. */
function normalizeNif(v: string | undefined): string | null {
  if (!v) return null;
  const digits = v.replace(/\D/g, "");
  return digits.length === 9 ? digits : null;
}

/** Converte "DD/MM/YYYY" → "YYYY-MM-DD". */
function ptDateToIso(s: string | undefined): string | null {
  if (!s) return null;
  const m = /^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/.exec(s.trim());
  if (!m) return null;
  const [, d, mo, y] = m;
  return `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
}

/**
 * Gera um id estável determinístico para um officer.
 * Usa SHA-256(nif|person|actType|startDate) truncado a 32 hex chars.
 */
export function officerId(
  nif: string | null,
  person: string,
  actType: string | null,
  startDate: string | null,
): string {
  const key = [nif ?? "", person.toUpperCase(), actType ?? "", startDate ?? ""].join("|");
  return "atos:" + createHash("sha256").update(key).digest("hex").slice(0, 32);
}

/**
 * Extrai cargo e tipo de ato do texto da publicação.
 */
function detectRoleAndAct(texto: string, tipoAto: string | undefined): { role: string | null; actType: string | null } {
  let role: string | null = null;
  for (const { re, role: r } of ROLE_PATTERNS) {
    if (re.test(texto)) { role = r; break; }
  }

  let actType: string | null = null;
  // Preferir tipoAto do campo externo se disponível
  if (tipoAto) {
    for (const { re, type } of ACT_PATTERNS) {
      if (re.test(tipoAto)) { actType = type; break; }
    }
  }
  if (!actType) {
    for (const { re, type } of ACT_PATTERNS) {
      if (re.test(texto)) { actType = type; break; }
    }
  }
  return { role, actType };
}

/**
 * Extrai data do ato do texto da publicação.
 * Padrões típicos: "Data do ato: DD/MM/YYYY", "data de DD/MM/YYYY"
 */
function extractActDate(texto: string): string | null {
  // Padrão explícito: "Data do ato: DD/MM/YYYY"
  const explicit = /data\s+do\s+ato[:\s]+(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{4})/i.exec(texto);
  if (explicit) return ptDateToIso(explicit[1]);

  // Padrão alternativo: "data de DD/MM/YYYY"
  const alt = /data\s+de[:\s]+(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{4})/i.exec(texto);
  if (alt) return ptDateToIso(alt[1]);

  return null;
}

/**
 * Extrai nomes de pessoas de padrões como:
 *   "Nome: MARIA FERNANDA COSTA RODRIGUES"
 *   "Nomeação de gerente: CARLOS ALBERTO PINTO MENDES"
 *   "administrador: PEDRO MIGUEL ALVES SANTOS, NIF 123456789"
 *   "Cessação de administrador: RUI JORGE LOPES BATISTA"
 */
function extractPersonNames(texto: string, actType: string | null, role: string | null): string[] {
  const names: string[] = [];

  // Padrão 1: "Nome: NOME COMPLETO"
  const nomeExplicit = /\bnome[:\s]+([A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ][A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ\s]+?)(?:[,\.]|NIF|\d|$)/gi;
  let m;
  while ((m = nomeExplicit.exec(texto)) !== null) {
    const name = m[1].trim();
    if (name.length > 3 && name.split(" ").length >= 2) {
      names.push(name);
    }
  }

  // Padrão 2: "Nomeação/Cessação de cargo: NOME COMPLETO"
  const cargoPattern = /(?:nomeação|cessação|altera[çc][aã]o)\s+de\s+(?:gerente|administrador(?:a)?)[:\s]+([A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ][A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ\s]+?)(?:[,\.]|NIF|\d|$)/gi;
  while ((m = cargoPattern.exec(texto)) !== null) {
    const name = m[1].trim();
    if (name.length > 3 && name.split(" ").length >= 2) {
      names.push(name);
    }
  }

  // Padrão 3: "administrador/gerente: NOME" (sem verbo de nomeação)
  const directRole = /(?:gerente|administrador(?:a)?)[:\s]+([A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ][A-ZÁÉÍÓÚÂÊÎÔÛÃÕÇ\s]+?)(?:[,\.]|NIF|\d|$)/gi;
  while ((m = directRole.exec(texto)) !== null) {
    const name = m[1].trim();
    if (name.length > 3 && name.split(" ").length >= 2 && !names.includes(name)) {
      names.push(name);
    }
  }

  // Deduplica mantendo a ordem de aparecimento
  const seen = new Set<string>();
  return names.filter((n) => {
    const key = n.toUpperCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ── parser principal ──────────────────────────────────────────────────────

/**
 * Processa um array de publicações brutas e extrai CompanyOfficer[].
 *
 * @param publications  Array de PublicacaoRaw (uma por ato/publicação)
 * @param companyNif    NIF da empresa (sobrepõe nipc do campo se fornecido)
 */
export function parseAtos(
  publications: PublicacaoRaw[],
  companyNif?: string,
): CompanyOfficer[] {
  const officers: CompanyOfficer[] = [];

  for (const pub of publications) {
    const texto = pub.texto ?? "";
    if (!texto.trim()) continue;

    const nif = normalizeNif(companyNif ?? pub.nipc);
    const companyName = pub.firma ?? null;
    const publicationId = pub.publicationId ?? null;
    const url = pub.url ?? null;
    const pubDate = ptDateToIso(pub.publicationDate);

    const { role, actType } = detectRoleAndAct(texto, pub.tipoAto);
    const actDate = extractActDate(texto) ?? pubDate;

    const names = extractPersonNames(texto, actType, role);

    if (names.length === 0) {
      // Publicação sem nome extraível — regista como linha anónima para arquivo
      const id = officerId(nif, "_unknown_" + publicationId, actType, actDate);
      officers.push({
        id,
        companyNif:    nif,
        companyName,
        personName:    "_unknown_",
        role,
        actType,
        startDate:     actDate,
        endDate:       null,
        publicationId,
        url,
        raw: { ...pub } as Record<string, unknown>,
      });
      continue;
    }

    for (const personName of names) {
      const id = officerId(nif, personName, actType, actDate);
      officers.push({
        id,
        companyNif:    nif,
        companyName,
        personName,
        role,
        actType,
        startDate:     actDate,
        endDate:       null,
        publicationId,
        url,
        raw: { ...pub } as Record<string, unknown>,
      });
    }
  }

  // Deduplica por id (mesmo ato repetido por listagem paginada)
  const byId = new Map<string, CompanyOfficer>();
  for (const o of officers) byId.set(o.id, o);
  return [...byId.values()];
}
