/** Espelho mínimo de indicatorDisplayLabel — tronco antes de «; Anual - INE…». */
export function catalogFieldLabel(label: string): string {
  const s = (label.split(";")[0] ?? label).replace(/\s*-\s*INE\b.*$/i, "").trim();
  if (!s) return label;
  return s.charAt(0).toUpperCase() + s.slice(1);
}
