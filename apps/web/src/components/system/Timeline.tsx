import type { YearBucket } from "../viz/ego";

export function Timeline({ buckets, onSelectYear }: { buckets: YearBucket[]; onSelectYear?: (year: number) => void }) {
  if (buckets.length === 0) return <div className="grid h-full place-items-center text-xs text-faint">Sem datas nos contratos.</div>;
  const max = Math.max(1, ...buckets.map((b) => b.value));
  return (
    <div className="flex h-full flex-col gap-1">
      {/* área das barras: flex-1 dá-lhe altura definida → a % das barras resolve */}
      <div className="flex min-h-0 flex-1 items-end gap-1">
        {buckets.map((b) => (
          <button
            key={b.year}
            onClick={() => onSelectYear?.(b.year)}
            title={`${b.year}: ${b.count} contrato(s)`}
            className="group flex h-full flex-1 items-end"
          >
            <div
              className="w-full rounded-t bg-gradient-to-t from-gold/30 to-gold/70 transition group-hover:from-gold/50 group-hover:to-gold"
              style={{ height: `${Math.max(2, (b.value / max) * 100)}%` }}
            />
          </button>
        ))}
      </div>
      {/* eixo dos anos */}
      <div className="flex gap-1">
        {buckets.map((b) => (
          <span key={b.year} className="flex-1 text-center font-mono text-[9px] text-faint">{b.year}</span>
        ))}
      </div>
    </div>
  );
}
