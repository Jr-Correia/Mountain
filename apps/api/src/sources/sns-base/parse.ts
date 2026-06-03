import type { Contract } from "../../domain/contract";
import { parseDate, parseEuroAmount } from "../base-gov/parse";

/** id estável a partir dos campos-chave (o dataset não traz id próprio). */
function hashId(parts: (string | number | null | undefined)[]): string {
  const str = parts.join("|");
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
  return "sns-" + (h >>> 0).toString(36);
}

/** Mapeia um registo do dataset Opendatasoft `portal-base` (SNS) para Contract. */
export function parseSnsRecord(r: any): Contract {
  const price = typeof r.preco_contratual === "number" ? r.preco_contratual : parseEuroAmount(r.preco_contratual);
  return {
    id: hashId([
      r.entidades_adjudicantes_normalizado, r.entidades_adjudicatarias_normalizado,
      r.data_de_celebracao_do_contrato, r.preco_contratual, (r.objeto_do_contrato ?? "").slice(0, 50),
    ]),
    source: "transparencia.sns.gov.pt",
    publicationDate: parseDate(r.data_de_publicacao),
    signingDate: parseDate(r.data_de_celebracao_do_contrato),
    contractType: r.tipos_de_contrato ?? null,
    procedureType: r.tipo_de_procedimento ?? null,
    contractingAuthority: r.entidades_adjudicantes_normalizado ?? null,
    contractingAuthorityNif: r.nifs_dos_adjudicantes ?? null,
    contractor: r.entidades_adjudicatarias_normalizado ?? null,
    contractorNif: r.nifs_das_adjudicatarias ?? null,
    objectDescription: r.objeto_do_contrato ?? null,
    cpv: r.cpvs ?? null,
    valueEur: price,
    finalValueEur: typeof r.preco_total_efetivo === "number" ? r.preco_total_efetivo : parseEuroAmount(r.preco_total_efetivo),
    priceChangeReason: r.causas_das_alteracoes_ao_preco || null,
    executionLocation: r.local_de_execucao ?? null,
    raw: r,
  };
}
