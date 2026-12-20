import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Syncs mobile tab drill-down state with browser history so the phone/browser
 * Back button returns to the previous mobile tab instead of leaving the route.
 * Only pushes history entries on mobile/tablet viewports (< 1024px).
 */
export function useMobileTabHistory<T extends string>(initialTab: T) {
  const [tab, setTab] = useState<T>(initialTab);
  const tabRef = useRef<T>(initialTab);
  const pushedDepthRef = useRef(0);

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      if (pushedDepthRef.current > 0) {
        pushedDepthRef.current -= 1;
      }
      const stateTab = (e.state as { __mobileTab?: T } | null)?.__mobileTab;
      setTab(stateTab || initialTab);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [initialTab]);

  const selectTab = useCallback(
    (nextTab: T) => {
      if (nextTab === tabRef.current) return;

      const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 1024;
      if (!isMobileViewport) {
        setTab(nextTab);
        return;
      }

      if (nextTab === initialTab && pushedDepthRef.current > 0) {
        window.history.back();
        return;
      }

      if (nextTab !== initialTab) {
        pushedDepthRef.current += 1;
        window.history.pushState(
          { ...(window.history.state as Record<string, unknown> | null), __mobileTab: nextTab },
          ''
        );
      }

      setTab(nextTab);
    },
    [initialTab]
  );

  return [tab, selectTab] as const;
}
