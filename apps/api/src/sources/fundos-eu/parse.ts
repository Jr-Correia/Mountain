/**
 * Parser puro para beneficiários/operações de Fundos Europeus (PRR/PT2020/PT2030).
 * Fonte primária: Dataset "Estrutura de Missão PRR - Entidades" (dados.gov.pt)
 * Slug: dataset-estrutura-de-missao-prr-entidades-1
 *
 * Colunas nativas:
 *   cd_entidade, dt_referencia, nif_entidade, ds_entidade, papel_entidade,
 *   atividade_economica, localizacao_sede, valor_contratado, valor_pago, cd_projeto
 *
 * 100% puro — sem rede, sem BD.
 */

import { parseNum } from "../../repo/indicators";
import type { EuGrant } from "../../repo/eu-grants";

/** Configuração que mapeia nomes de colunas e metadados de programa/fundo. */
export interface EuGrantCfg {
  /** Programa (ex: "PRR", "PT2020", "PT2030") */
  programme: string;
  /** Fundo europeu (ex: "RRF", "FEDER", "FSE", "FC") */
  fund: string;
  /** Coluna com o NIF do beneficiário */
  colNif: string;
  /** Coluna com o nome do beneficiário */
  colName: string;
  /** Coluna com o código/título da operação/projecto */
  colProject: string;
  /** Coluna com o montante aprovado/contratado */
  colApproved: string;
  /** Coluna com o montante pago */
  colPaid: string;
  /** Coluna com o município / localização */
  colMunicipality: string;
}

// ── normalização de NIF ──────────────────────────────────────────────────────

/**
 * Normaliza um NIF para string de exactamente 9 dígitos, ou null se inválido.
 * Suporta: número inteiro, string "505305500", "PT508188423", "505 305 500", etc.
 */
export function normalizeNif(v: unknown): string | null {
  if (v == null) return null;
  const digits = String(v).replace(/\D/g, "");
  if (digits.length !== 9) return null;
  return digits;
}

// ── construção de id estável ─────────────────────────────────────────────────

/**
 * Produz um id estável para a linha.
 * Estratégia: "prr:" + cd_projeto + ":" + nif  (ambos identificam univocamente
 * a relação beneficiário-projecto no dataset PRR Entidades).
 * Se cd_projeto estiver ausente, usa hash SHA-256 truncado.
 */
function buildId(cfg: EuGrantCfg, rec: Record<string, unknown>): string {
  const project = String(rec[cfg.colProject] ?? "").trim();
  const nif = normalizeNif(rec[cfg.colNif]) ?? String(rec[cfg.colNif] ?? "").trim();
  const muni = String(rec[cfg.colMunicipality] ?? "").trim();

  if (project) {
    // inclui município para separar a mesma entidade em projectos partilhados
    const muniPart = muni ? `:${muni}` : "";
    return `${cfg.programme.toLowerCase()}:${project}:${nif}${muniPart}`;
  }

  // fallback: hash determinístico
  const key = `${cfg.programme}|${nif}|${String(rec[cfg.colName] ?? "")}`;
  let h = 0;
  for (let i = 0; i < key.length; i++) {
    h = (Math.imul(31, h) + key.charCodeAt(i)) >>> 0;
  }
  return `${cfg.programme.toLowerCase()}:hash:${h.toString(16).padStart(8, "0")}`;
}

// ── mapper principal ─────────────────────────────────────────────────────────

/**
 * Converte um registo cru (objecto chave→valor) num EuGrant normalizado.
 *
 * @param rec    - linha do dataset como { coluna: valor }
 * @param cfg    - mapa de colunas + metadados de programa
 */
export function mapEuGrant(rec: Record<string, unknown>, cfg: EuGrantCfg): EuGrant {
  return {
    id: buildId(cfg, rec),
    programme: cfg.programme,
    fund: cfg.fund,
    beneficiaryName: rec[cfg.colName] != null ? String(rec[cfg.colName]).trim() || null : null,
    beneficiaryNif: normalizeNif(rec[cfg.colNif]),
    operationTitle: rec[cfg.colProject] != null ? String(rec[cfg.colProject]).trim() || null : null,
    approvedAmount: parseNum(rec[cfg.colApproved]),
    paidAmount: parseNum(rec[cfg.colPaid]),
    municipality: rec[cfg.colMunicipality] != null ? String(rec[cfg.colMunicipality]).trim() || null : null,
    region: null,       // não disponível no dataset de entidades; seria necessário enrich
    startDate: null,    // disponível no dataset de projetos (cd_projeto join)
    endDate: null,      // idem
    status: null,
    url: null,
    raw: rec,
  };
}
