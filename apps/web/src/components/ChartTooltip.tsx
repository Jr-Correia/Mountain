export function ChartTooltip({ active, payload, label, formatter }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-line bg-ink-2 px-3 py-2 text-xs shadow-2xl">
      <div className="mb-1 font-medium text-text">{label ?? payload[0]?.name}</div>
      {payload.map((p: any, i: number) => (
        <div key={i} className="flex items-center gap-2 text-muted">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color || p.payload?.fill }} />
          <span className="tnum">{formatter ? formatter(p.value, p.payload) : p.value}</span>
        </div>
      ))}
    </div>
  );
}
