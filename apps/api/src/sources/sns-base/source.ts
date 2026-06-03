import type { RecordSource } from "../../ingest";

const ENDPOINT = "https://transparencia.sns.gov.pt/api/explore/v2.1/catalog/datasets/portal-base/records";

/** Fonte real: contratos públicos da Saúde (Opendatasoft), paginada. */
export function snsHttpSource(max = 2000, pageSize = 100): RecordSource {
  return {
    async *records() {
      let offset = 0;
      while (offset < max) {
        const limit = Math.min(pageSize, max - offset);
        const url = `${ENDPOINT}?limit=${limit}&offset=${offset}&order_by=data_de_publicacao%20DESC`;
        const res = await fetch(url);
        if (!res.ok) break;
        const j: any = await res.json();
        const results: any[] = j.results ?? [];
        if (results.length === 0) break;
        for (const r of results) yield r;
        offset += results.length;
        if (results.length < limit) break;
      }
    },
  };
}
