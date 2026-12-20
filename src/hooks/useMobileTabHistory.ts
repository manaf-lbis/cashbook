import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Syncs mobile tab drill-down state with browser history so the phone/browser
 * Back button steps back through visited mobile tabs (e.g., Ledger -> Billers -> Months)
 * instead of immediately leaving the route. Only active on mobile/tablet (< 1024px).
 */
export function useMobileTabHistory<T extends string>(initialTab: T) {
  const [tab, setTab] = useState<T>(initialTab);
  const tabRef = useRef<T>(initialTab);

  useEffect(() => {
    tabRef.current = tab;
  }, [tab]);

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const stateTab = (e.state as { __mobileTab?: T } | null)?.__mobileTab;
      setTab(stateTab || initialTab);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [initialTab]);

  const selectTab = useCallback((nextTab: T) => {
    if (nextTab === tabRef.current) return;

    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 1024;
    if (isMobileViewport) {
      window.history.pushState(
        { ...(window.history.state as Record<string, unknown> | null), __mobileTab: nextTab },
        ''
      );
    }

    setTab(nextTab);
  }, []);

  return [tab, selectTab] as const;
}
