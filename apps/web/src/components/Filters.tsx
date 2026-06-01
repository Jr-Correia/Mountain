import type { ChangeEvent } from "react";

export interface FilterState {
  q: string; authority: string; procedure: string; minValue: string; dateFrom: string; dateTo: string;
}
export const emptyFilters: FilterState = { q: "", authority: "", procedure: "", minValue: "", dateFrom: "", dateTo: "" };

const inputCls =
  "w-full rounded-md border border-line bg-ink-2 px-3 py-2 text-sm text-text placeholder:text-faint outline-none transition focus:border-gold/60 focus:ring-1 focus:ring-gold/30";
const labelCls = "mb-1 block text-[11px] uppercase tracking-wider text-faint";

export function Filters({ value, onChange, onSubmit, onClear }: {
  value: FilterState; onChange: (f: FilterState) => void; onSubmit: () => void; onClear: () => void;
}) {
  const set = (k: keyof FilterState) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    onChange({ ...value, [k]: e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="rounded-xl border border-line bg-surface/70 p-5">
      <h2 className="mb-4 font-display text-lg font-semibold text-text">Filtros</h2>
      <div className="space-y-4">
        <div><label className={labelCls}>Pesquisa livre</label>
          <input className={inputCls} placeholder="objeto, entidades…" value={value.q} onChange={set("q")} /></div>
        <div><label className={labelCls}>Adjudicante</label>
          <input className={inputCls} placeholder="ex.: Município de Exemplo" value={value.authority} onChange={set("authority")} /></div>
        <div><label className={labelCls}>Procedimento</label>
          <select className={inputCls} value={value.procedure} onChange={set("procedure")}>
            <option value="">Todos</option>
            <option value="Ajuste Direto">Ajuste Direto</option>
            <option value="Concurso Público">Concurso Público</option>
          </select>
        </div>
        <div><label className={labelCls}>Valor mínimo (€)</label>
          <input type="number" className={inputCls} placeholder="0" value={value.minValue} onChange={set("minValue")} /></div>
        <div className="grid grid-cols-2 gap-2">
          <div><label className={labelCls}>De</label>
            <input type="date" className={inputCls} value={value.dateFrom} onChange={set("dateFrom")} /></div>
          <div><label className={labelCls}>Até</label>
            <input type="date" className={inputCls} value={value.dateTo} onChange={set("dateTo")} /></div>
        </div>
      </div>
      <div className="mt-5 flex gap-2">
        <button type="submit" className="flex-1 rounded-md bg-gold px-4 py-2 text-sm font-semibold text-ink transition hover:brightness-110">
          Pesquisar
        </button>
        <button type="button" onClick={onClear} className="rounded-md border border-line px-3 py-2 text-sm text-muted transition hover:border-gold/40 hover:text-text">
          Limpar
        </button>
      </div>
    </form>
  );
}
