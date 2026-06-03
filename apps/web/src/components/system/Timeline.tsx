import type { YearBucket } from "../viz/ego";

export function Timeline({ buckets, onSelectYear }: { buckets: YearBucket[]; onSelectYear?: (year: number) => void }) {
  if (buckets.length === 0) return <div className="grid h-full place-items-center text-xs text-faint">Sem datas nos contratos.</div>;
  const max = Math.max(1, ...buckets.map((b) => b.value));
  return (
    <div className="flex h-full items-end gap-1">
      {buckets.map((b) => (
        <button
          key={b.year}
          onClick={() => onSelectYear?.(b.year)}
          title={`${b.year}: ${b.count} contrato(s)`}
          className="group flex flex-1 flex-col items-center justify-end gap-1"
        >
          <div
            className="w-full rounded-t bg-gradient-to-t from-gold/30 to-gold/70 transition group-hover:from-gold/50 group-hover:to-gold"
            style={{ height: `${Math.max(2, (b.value / max) * 100)}%` }}
          />
          <span className="font-mono text-[9px] text-faint">{b.year}</span>
        </button>
      ))}
    </div>
  );
}
