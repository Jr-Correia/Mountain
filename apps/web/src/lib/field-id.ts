export function encodeFieldSlice(baseId: string, region: string, category: string): string {
  return `${baseId}|r=${encodeURIComponent(region)}&c=${encodeURIComponent(category)}`;
}
