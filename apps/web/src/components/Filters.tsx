export interface FilterState {
  q: string; authority: string; procedure: string; minValue: string; dateFrom: string; dateTo: string;
}
export const emptyFilters: FilterState = { q: "", authority: "", procedure: "", minValue: "", dateFrom: "", dateTo: "" };

export function Filters({ value, onChange, onSubmit }: {
  value: FilterState; onChange: (f: FilterState) => void; onSubmit: () => void;
}) {
  const set = (k: keyof FilterState) => (e: any) => onChange({ ...value, [k]: e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} style={{ display: "grid", gap: 8, maxWidth: 420 }}>
      <input placeholder="Pesquisa livre (objeto, entidades)" value={value.q} onChange={set("q")} />
      <input placeholder="Adjudicante (ex.: Município de Exemplo)" value={value.authority} onChange={set("authority")} />
      <select value={value.procedure} onChange={set("procedure")}>
        <option value="">Todos os procedimentos</option>
        <option value="Ajuste Direto">Ajuste Direto</option>
        <option value="Concurso Público">Concurso Público</option>
      </select>
      <input type="number" placeholder="Valor mínimo (€)" value={value.minValue} onChange={set("minValue")} />
      <div style={{ display: "flex", gap: 8 }}>
        <input type="date" value={value.dateFrom} onChange={set("dateFrom")} />
        <input type="date" value={value.dateTo} onChange={set("dateTo")} />
      </div>
      <button type="submit">Pesquisar</button>
    </form>
  );
}
