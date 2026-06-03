import type { ChangeEvent } from "react";

export interface FilterState {
  q: string; authority: string; contractor: string; procedure: string; minValue: string; dateFrom: string; dateTo: string;
}
export const emptyFilters: FilterState = { q: "", authority: "", contractor: "", procedure: "", minValue: "", dateFrom: "", dateTo: "" };

const inputCls =
  "w-full rounded-md border border-line bg-ink-2 px-3 py-2 text-sm text-text placeholder:text-faint outline-none transition focus:border-gold/60 focus:ring-1 focus:ring-gold/30";
const labelCls = "mb-1 block text-[11px] uppercase tracking-wider text-faint";

const YEARS = ["2025", "2024", "2023"];

export function Filters({ value, onChange, onSubmit, onClear, onApply }: {
  value: FilterState;
  onChange: (f: FilterState) => void;
  onSubmit: () => void;
  onClear: () => void;
  onApply: (f: FilterState) => void;
}) {
  const set = (k: keyof FilterState) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    onChange({ ...value, [k]: e.target.value });
  const activeYear = value.dateFrom === `${value.dateFrom.slice(0, 4)}-01-01` && value.dateTo === `${value.dateFrom.slice(0, 4)}-12-31` ? value.dateFrom.slice(0, 4) : "";

  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="rounded-xl border border-line bg-surface/70 p-5">
      <h2 className="mb-4 font-display text-lg font-semibold text-text">Filtros</h2>

      <div className="mb-4">
        <label className={labelCls}>Período</label>
        <div className="flex flex-wrap gap-1.5">
          {YEARS.map((y) => (
            <button key={y} type="button"
              onClick={() => onApply({ ...value, dateFrom: `${y}-01-01`, dateTo: `${y}-12-31` })}
              className={`rounded-md border px-2.5 py-1 text-xs transition ${activeYear === y ? "border-gold/60 bg-gold-soft text-gold" : "border-line text-muted hover:border-gold/40 hover:text-text"}`}>
              {y}
            </button>
          ))}
          <button type="button"
            onClick={() => onApply({ ...value, dateFrom: "", dateTo: "" })}
            className={`rounded-md border px-2.5 py-1 text-xs transition ${!value.dateFrom && !value.dateTo ? "border-gold/60 bg-gold-soft text-gold" : "border-line text-muted hover:border-gold/40 hover:text-text"}`}>
            Tudo
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <div><label className={labelCls}>Pesquisa livre</label>
          <input className={inputCls} placeholder="objeto, entidades…" value={value.q} onChange={set("q")} /></div>
        <div><label className={labelCls}>Adjudicante</label>
          <input className={inputCls} placeholder="ex.: Câmara de Vale Verde" value={value.authority} onChange={set("authority")} /></div>
        <div><label className={labelCls}>Adjudicatário</label>
          <input className={inputCls} placeholder="ex.: Construções Beta" value={value.contractor} onChange={set("contractor")} /></div>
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
