/** IDs de campo com recorte dimensional: `ind:ine:xxx|r=1&c=HM` */

export interface FieldSlice {
  region: string;
  category: string;
}

const SEP = "|";

export function parseFieldId(id: string): { baseId: string; slice: FieldSlice | null; family: boolean } {
  const i = id.indexOf(SEP);
  const baseId = i < 0 ? id : id.slice(0, i);
  const family = baseId.endsWith("@family");
  if (i < 0) return { baseId, slice: null, family };
  const params = new URLSearchParams(id.slice(i + 1));
  const region = params.get("r");
  const category = params.get("c");
  if (region == null || category == null) return { baseId, slice: null, family };
  return { baseId, slice: { region, category }, family };
}

export function encodeFieldId(baseId: string, slice: FieldSlice): string {
  return `${baseId}|r=${encodeURIComponent(slice.region)}&c=${encodeURIComponent(slice.category)}`;
}

export function indicatorIdFromField(baseId: string): string | null {
  const core = baseId.endsWith("@family") ? baseId.slice(0, -"@family".length) : baseId;
  if (!core.startsWith("ind:")) return null;
  return core.slice(4);
}
