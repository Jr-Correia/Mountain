// Constrói a ontologia (tipos + links) e expõe o singleton.
// REGRA (arquitetura §1.7): nenhum SQL de relação novo fora deste registry.
import { OntologyRegistry } from "./registry";
import { entidade } from "./objects/entidade";
import { contrato } from "./objects/contrato";
import { municipio } from "./objects/municipio";
import { evento } from "./objects/evento";
import { eleito } from "./objects/eleito";
import { sancaoEmpresa } from "./objects/sancao-empresa";
import { indicador } from "./objects/indicador";
import { LINKS } from "./links";

export function buildOntology(): OntologyRegistry {
  const r = new OntologyRegistry();
  r.registerType(entidade);
  r.registerType(contrato);
  r.registerType(municipio);
  r.registerType(evento);
  r.registerType(eleito);
  r.registerType(sancaoEmpresa);
  r.registerType(indicador);
  for (const l of LINKS) r.registerLink(l);
  return r;
}

let singleton: OntologyRegistry | null = null;
export function getOntology(): OntologyRegistry {
  if (!singleton) singleton = buildOntology();
  return singleton;
}
