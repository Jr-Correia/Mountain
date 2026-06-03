// Placeholders de carregamento — dão sensação de rapidez (a página desenha-se
// logo com a forma do conteúdo em vez de "A carregar…").

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded bg-surface-2 ${className}`} />;
}

/** Linhas de tabela em esqueleto. */
export function SkeletonRows({ rows = 8, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r} className="border-b border-line/60 last:border-0">
          {Array.from({ length: cols }).map((_, c) => (
            <td key={c} className="px-4 py-3">
              <Skeleton className={`h-3 ${c === 0 ? "w-3/4" : "w-12"}`} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** Bloco de cartões/KPIs em esqueleto. */
export function SkeletonCards({ n = 4 }: { n?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
      {Array.from({ length: n }).map((_, i) => (
        <div key={i} className="rounded-lg border border-line bg-surface-2 p-4">
          <Skeleton className="h-2.5 w-16" />
          <Skeleton className="mt-2 h-5 w-20" />
        </div>
      ))}
    </div>
  );
}
