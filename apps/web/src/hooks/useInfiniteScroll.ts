import { useEffect, useRef, type RefObject } from "react";

/** Dispara onLoadMore quando o sentinel no fundo do contentor scrollável entra em vista. */
export function useInfiniteScroll(
  containerRef: RefObject<HTMLElement | null>,
  onLoadMore: () => void,
  enabled: boolean,
) {
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  useEffect(() => {
    if (!enabled) return;
    const root = containerRef.current;
    if (!root) return;
    const sentinel = root.querySelector("[data-infinite-sentinel]");
    if (!sentinel) return;

    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onLoadMoreRef.current();
      },
      { root, rootMargin: "80px", threshold: 0 },
    );
    obs.observe(sentinel);
    return () => obs.disconnect();
  }, [containerRef, enabled]);
}
