'use client';

import { useEffect, useRef } from 'react';

export function useInfiniteScroll(
  onLoadMore: () => void,
  hasMore: boolean,
  isFetching = false,
  rootRef?: React.RefObject<HTMLElement | null>,
  refreshKey?: unknown
) {
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || isFetching) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          onLoadMore();
        }
      },
      {
        root: rootRef?.current ?? null,
        rootMargin: '200px',
      }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [onLoadMore, hasMore, isFetching, rootRef, refreshKey]);

  return sentinelRef;
}
