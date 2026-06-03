import { DISTRICT_GRID, GRID_COLS, GRID_ROWS } from "./pt-district-grid";
import { riskColor } from "./colors";
import type { DistrictRisk } from "./geo-aggregate";

export type CartogramMetric = "tension" | "spending" | "signals";

/** Score 0..100 de um distrito para a métrica escolhida. `max` é o máximo da métrica
 *  no conjunto (para normalizar gasto/sinais). Tensão já vem em 0..100. */
export function cartoScore(d: DistrictRisk, metric: CartogramMetric, max: number): number {
  if (metric === "tension") return Math.max(0, Math.min(100, d.tension));
  const v = metric === "spending" ? d.spending : d.signals;
  return max > 0 ? (v / max) * 100 : 0;
}

const rgba = (s: number) => { const [r, g, b, a] = riskColor(s); return `rgba(${r},${g},${b},${a / 255})`; };

/** Cartograma de mosaicos 5×7 por distrito (alternativa ao mapa deck.gl). */
export function Cartogram({ data, metric = "tension", selected, onPick, compact }: {
  data: DistrictRisk[]; metric?: CartogramMetric; selected?: string | null; onPick?: (d: DistrictRisk) => void; compact?: boolean;
}) {
  const byDistrict = new Map(data.map((d) => [d.district, d]));
  const max = Math.max(1, ...data.map((d) => (metric === "spending" ? d.spending : metric === "signals" ? d.signals : 0)));
  const districtAt = (col: number, row: number) =>
    Object.keys(DISTRICT_GRID).find((k) => DISTRICT_GRID[k].col === col && DISTRICT_GRID[k].row === row);

  const cells = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const name = districtAt(col, row);
      const d = name ? byDistrict.get(name) : undefined;
      cells.push(
        <div key={`${col},${row}`}>
          {name && d ? (
            <div className={`dtile${selected === d.district ? " sel" : ""}`}
              style={{ background: rgba(cartoScore(d, metric, max)) }}
              onClick={() => onPick?.(d)}
              title={`${d.district} · tensão ${Math.round(d.tension)} · sinais ${d.signals}`}>
              <span className="code">{DISTRICT_GRID[name].code}</span>
              {!compact && <span className="rv">{Math.round(cartoScore(d, metric, max))}</span>}
            </div>
          ) : name ? (
            <div className="dtile" style={{ background: "var(--panel)", opacity: 0.5 }} title={`${name} · sem dados`}>
              <span className="code" style={{ color: "var(--ink-4)" }}>{DISTRICT_GRID[name].code}</span>
            </div>
          ) : <div />}
        </div>,
      );
    }
  }
  return <div className="cartogram" style={{ gridTemplateColumns: `repeat(${GRID_COLS}, 1fr)` }}>{cells}</div>;
}
