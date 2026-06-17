// Registry da ontologia (padrão do ask/registry): valida a estrutura no registo
// — ids únicos, referências entre tipos/links existentes, props de sort/filter
// declaradas. A validação contra a BASE DE DADOS (schema/índices/volumetria)
// vive em validate.ts e corre no arranque do servidor.
import type { LinkTypeDef, ObjectTypeDef } from "./types";

export class OntologyRegistry {
  private types = new Map<string, ObjectTypeDef>();
  private links = new Map<string, LinkTypeDef>();

  registerType(def: ObjectTypeDef): void {
    if (this.types.has(def.id)) throw new Error(`tipo duplicado: ${def.id}`);
    const names = new Set(def.props.map((p) => p.name));
    if (!names.has(def.titleProp)) throw new Error(`titleProp "${def.titleProp}" não é prop declarada de ${def.id}`);
    if (def.subtitleProp && !names.has(def.subtitleProp)) {
      throw new Error(`subtitleProp "${def.subtitleProp}" não é prop declarada de ${def.id}`);
    }
    if (!names.has(def.defaultSort.prop)) {
      throw new Error(`defaultSort.prop "${def.defaultSort.prop}" não é prop declarada de ${def.id}`);
    }
    const dupCols = def.props.length !== new Set(def.props.map((p) => p.col)).size;
    if (dupCols) throw new Error(`props com colunas duplicadas em ${def.id}`);
    this.types.set(def.id, def);
  }

  registerLink(def: LinkTypeDef): void {
    if (this.links.has(def.id)) throw new Error(`link duplicado: ${def.id}`);
    const one = this.types.get(def.oneType);
    if (!one) throw new Error(`link ${def.id}: oneType "${def.oneType}" não registado`);
    const many = this.types.get(def.manyType);
    if (!many) throw new Error(`link ${def.id}: manyType "${def.manyType}" não registado`);
    if (!one.props.some((p) => p.name === def.oneKeyProp)) {
      throw new Error(`link ${def.id}: oneKeyProp "${def.oneKeyProp}" não é prop de ${def.oneType}`);
    }
    this.links.set(def.id, def);
  }

  getType(id: string): ObjectTypeDef | undefined {
    return this.types.get(id);
  }
  listTypes(): ObjectTypeDef[] {
    return [...this.types.values()];
  }
  getLink(id: string): LinkTypeDef | undefined {
    return this.links.get(id);
  }
  listLinks(): LinkTypeDef[] {
    return [...this.links.values()];
  }
  /** Links em que o tipo participa (de qualquer um dos lados). */
  linksOf(typeId: string): LinkTypeDef[] {
    return this.listLinks().filter((l) => l.oneType === typeId || l.manyType === typeId);
  }

  /** Hash estável das defs — entra nas chaves de cache e no GET /ontology. */
  version(): string {
    const canon = JSON.stringify({
      types: this.listTypes().map((t) => ({ ...t, search: t.search ? "fn" : undefined })),
      links: this.listLinks(),
    });
    return Bun.hash(canon).toString(36);
  }
}
