import { useEffect, useRef } from 'react';

/**
 * Keeps the active month button centered/visible inside a scrollable left-panel
 * calendar container on initial load, after skeleton/data mount, month selection,
 * and mobile tab switch.
 */
export function useScrollActiveMonth(
  activeKey: string,
  itemCount: number,
  isReady = true,
  extraTrigger?: string | number | boolean
) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const didInitialScroll = useRef(false);

  useEffect(() => {
    if (!isReady || itemCount === 0) return;
    let rafId = 0;

    rafId = window.requestAnimationFrame(() => {
      const container = listRef.current;
      if (!container || container.clientHeight === 0) return;

      const activeEl = container.querySelector<HTMLElement>(`[data-month-key="${activeKey}"]`);
      if (!activeEl) return;

      const containerRect = container.getBoundingClientRect();
      const elRect = activeEl.getBoundingClientRect();
      const offsetTop = elRect.top - containerRect.top + container.scrollTop;
      const targetTop = Math.max(
        0,
        offsetTop - container.clientHeight / 2 + activeEl.offsetHeight / 2
      );

      container.scrollTo({
        top: targetTop,
        behavior: didInitialScroll.current ? 'smooth' : 'auto',
      });
      didInitialScroll.current = true;
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [activeKey, itemCount, isReady, extraTrigger]);

  return listRef;
}
