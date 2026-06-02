import type { ReactNode } from "react";

export interface Column<T> {
  key: string;
  label: string;
  align?: "left" | "right";
  render?: (row: T) => ReactNode;
}

export function DataTable<T extends Record<string, any>>({
  columns,
  rows,
  keyField,
}: {
  columns: Column<T>[];
  rows: T[];
  keyField: keyof T;
}) {
  return (
    <div className="overflow-auto">
      <table className="w-full border-collapse font-mono text-xs">
        <thead>
          <tr className="border-b border-line text-faint">
            {columns.map((c) => (
              <th
                key={c.key}
                className={`px-3 py-2 font-medium uppercase tracking-wider ${
                  c.align === "right" ? "text-right" : "text-left"
                }`}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={String(row[keyField])} className="border-b border-line-soft/60 hover:bg-surface/60">
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={`px-3 py-2 tabular-nums text-muted ${c.align === "right" ? "text-right" : "text-left"}`}
                >
                  {c.render ? c.render(row) : String(row[c.key] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
