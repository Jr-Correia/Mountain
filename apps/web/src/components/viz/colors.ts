export const SECTOR_COLOR: Record<string, string> = {
  "Saúde": "#4ec5b8", "Obras": "#d8a64a", "TI": "#7c9cff", "Energia": "#f0a35e",
  "Transportes": "#b07cff", "Educação": "#6ec5e9", "Cultura": "#e09bd0", "Alimentar": "#9ccc65",
  "Ambiente": "#66bb8a", "Serviços": "#c0a8e0", "Manutenção": "#c9a87c", "Defesa": "#8a9bb0", "Outros": "#6a7180",
};
export const FLAG_COLOR = "#e5575b";
export const colorOfSector = (s: string): string => SECTOR_COLOR[s] ?? "#6a7180";

/** Risk 0–100 → [r,g,b,a] (teal → gold → red) for deck.gl layers. */
export function riskColor(score: number): [number, number, number, number] {
  const t = Math.max(0, Math.min(100, score)) / 100;
  const stops: [number, [number, number, number]][] = [
    [0, [78, 197, 184]], [0.5, [216, 166, 74]], [1, [229, 87, 91]],
  ];
  let lo = stops[0], hi = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) if (t >= stops[i][0] && t <= stops[i + 1][0]) { lo = stops[i]; hi = stops[i + 1]; break; }
  const span = hi[0] - lo[0] || 1;
  const k = (t - lo[0]) / span;
  const mix = (a: number, b: number) => Math.round(a + (b - a) * k);
  return [mix(lo[1][0], hi[1][0]), mix(lo[1][1], hi[1][1]), mix(lo[1][2], hi[1][2]), 200];
}
