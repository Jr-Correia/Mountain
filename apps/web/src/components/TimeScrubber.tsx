/**
 * TimeScrubber — seletor de ano com slider e input numérico.
 * Intervalo: 1755 (terramoto de Lisboa) → 2026.
 */

const ANO_MIN = 1755;
const ANO_MAX = 2026;

interface TimeScrubberProps {
  year: number;
  onChange: (year: number) => void;
}

export function TimeScrubber({ year, onChange }: TimeScrubberProps) {
  const pct = ((year - ANO_MIN) / (ANO_MAX - ANO_MIN)) * 100;

  function handleSlider(e: React.ChangeEvent<HTMLInputElement>) {
    onChange(Number(e.target.value));
  }

  function handleInput(e: React.ChangeEvent<HTMLInputElement>) {
    const v = Number(e.target.value);
    if (!isNaN(v) && v >= ANO_MIN && v <= ANO_MAX) onChange(v);
  }

  // Marcos históricos visíveis abaixo do slider
  const markers = [1755, 1820, 1910, 1926, 1933, 1974, 1986, 2000, 2011, 2026];

  return (
    <div className="rounded-xl border border-line bg-surface/70 px-5 py-4">
      <div className="mb-1 flex items-center justify-between gap-4">
        <span className="text-[11px] uppercase tracking-wider text-faint">Selecionar ano</span>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={ANO_MIN}
            max={ANO_MAX}
            value={year}
            onChange={handleInput}
            className="w-20 rounded border border-line bg-ink px-2 py-0.5 text-center font-mono text-sm text-gold tnum focus:outline-none focus:ring-1 focus:ring-gold/40"
          />
          <span className="text-xs text-faint">/{ANO_MAX}</span>
        </div>
      </div>

      <div className="relative mt-2">
        <input
          type="range"
          min={ANO_MIN}
          max={ANO_MAX}
          value={year}
          step={1}
          onChange={handleSlider}
          className="w-full accent-[#d8a64a]"
          style={{ cursor: "pointer" }}
        />
        {/* Indicador de posição */}
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 -translate-y-1 w-0.5 h-2 bg-gold/60 rounded"
          style={{ left: `${pct}%` }}
        />
      </div>

      {/* Marcadores de época */}
      <div className="relative mt-1 h-4">
        {markers.map((m) => {
          const p = ((m - ANO_MIN) / (ANO_MAX - ANO_MIN)) * 100;
          return (
            <button
              key={m}
              onClick={() => onChange(m)}
              className="absolute -translate-x-1/2 text-[9px] text-faint hover:text-gold transition"
              style={{ left: `${p}%` }}
              title={`Ir para ${m}`}
            >
              {m}
            </button>
          );
        })}
      </div>
    </div>
  );
}
