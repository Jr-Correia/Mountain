// Relatório de boot da ontologia, partilhado com resolvers/rotas.
// O server.ts corre validateOntology no arranque e deposita aqui o resultado;
// os resolvers usam os ESTADOS efetivos (volumetria) e as rotas expõem-no.
import type { OntologyReport } from "./validate";

let last: OntologyReport | null = null;

export function setOntologyReport(r: OntologyReport): void {
  last = r;
}
export function getOntologyReport(): OntologyReport | null {
  return last;
}
