/**
 * Conector de ingestão do Tribunal de Contas.
 * Orquestra: fetchReports → archiveRaw (HTML da página de anos) → upsertAuditReports.
 * Tolerante: erros de rede/parse são absorvidos; devolve { audits: 0 } em falha.
 */

import { fetchReports, ANOS_URL } from "./reports";
import type { AuditRecord } from "./reports";
import { archiveRaw } from "../../repo/source-files";
import { upsertAuditReports } from "../../repo/audits";

export type { AuditRecord };

export interface IngestTCResult {
  audits: number;
}

/**
 * Ingere relatórios de auditoria do Tribunal de Contas.
 * - Faz fetch das páginas de listagem (anos recentes)
 * - Arquiva o HTML da página principal como evidência cru
 * - Faz upsert dos registos em audit_reports
 */
export async function ingestTC(): Promise<IngestTCResult> {
  let audits = 0;
  try {
    // 1. Buscar página de anos para arquivo cru
    let anosHtml: string | null = null;
    try {
      const res = await fetch(ANOS_URL, {
        headers: {
          "Accept": "text/html",
          "User-Agent": "Mountain-OSINT/1.0 (transparencia.pt)",
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (res.ok) anosHtml = await res.text();
    } catch (e) {
      console.warn("[ingestTC] falha ao buscar Anos.aspx:", (e as any)?.message ?? e);
    }

    // 2. Arquivar HTML cru (best-effort — não bloqueia ingestão)
    if (anosHtml) {
      try {
        await archiveRaw(
          {
            source: "Tribunal de Contas",
            kind: "html",
            fileName: "relatorios-auditoria-anos.html",
            url: ANOS_URL,
            meta: { scraper: "tc-item-divs", fetched_at: new Date().toISOString() },
          },
          Buffer.from(anosHtml, "utf-8"),
        );
      } catch (e) {
        console.warn("[ingestTC] falha ao arquivar HTML:", (e as any)?.message ?? e);
      }
    }

    // 3. Fetch completo dos relatórios (todos os anos disponíveis dentro do limite)
    const records = await fetchReports();

    // 4. Upsert
    if (records.length > 0) {
      audits = await upsertAuditReports(records);
      console.log(`[ingestTC] ${audits} relatórios inseridos/actualizados`);
    } else {
      console.warn("[ingestTC] nenhum relatório obtido (site indisponível ou estrutura alterada)");
    }
  } catch (e) {
    console.warn("[ingestTC] erro inesperado:", (e as any)?.message ?? e);
  }
  return { audits };
}
