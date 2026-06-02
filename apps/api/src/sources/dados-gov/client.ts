// Cliente genérico para o dados.gov.pt (plataforma uData).
// Os recursos (ficheiros) têm URLs com timestamp que muda a cada atualização
// semanal, por isso resolvemos sempre o mais recente em runtime a partir da API.

const API = "https://dados.gov.pt/api/1";

export interface DadosGovResource {
  id?: string;
  title?: string;
  format?: string;
  url: string;
  last_modified?: string;
  created_at?: string;
}

export interface DadosGovDataset {
  id: string;
  slug?: string;
  title?: string;
  resources: DadosGovResource[];
}

export async function getDataset(slug: string): Promise<DadosGovDataset> {
  const res = await fetch(`${API}/datasets/${slug}/`);
  if (!res.ok) throw new Error(`dados.gov.pt dataset ${slug}: HTTP ${res.status}`);
  return (await res.json()) as DadosGovDataset;
}

/** Recursos que correspondem ao padrão (testado contra title e url), do mais recente para o mais antigo. */
export function matchResources(ds: DadosGovDataset, pattern: RegExp): DadosGovResource[] {
  const hits = (ds.resources ?? []).filter(
    (r) => pattern.test(r.title ?? "") || pattern.test(r.url ?? ""),
  );
  return hits.sort((a, b) => resourceStamp(b).localeCompare(resourceStamp(a)));
}

function resourceStamp(r: DadosGovResource): string {
  return r.last_modified ?? r.created_at ?? r.url ?? "";
}

/** URL de download do recurso mais recente que corresponde ao padrão. */
export async function resolveResourceUrl(slug: string, pattern: RegExp): Promise<string> {
  const ds = await getDataset(slug);
  const [best] = matchResources(ds, pattern);
  if (!best) throw new Error(`dados.gov.pt: nenhum recurso em ${slug} corresponde a ${pattern}`);
  return best.url;
}
