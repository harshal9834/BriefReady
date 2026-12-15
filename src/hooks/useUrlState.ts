import { useCallback, useEffect, useState } from 'react';
import {
  buildAppUrl,
  parseAppUrl,
  type AppUrlState,
} from '../lib/urlState.ts';

function readCurrentUrlState(): AppUrlState {
  if (typeof window === 'undefined') {
    return parseAppUrl('/', '');
  }
  return parseAppUrl(window.location.pathname, window.location.search);
}

export function useUrlState() {
  const [urlState, setUrlState] = useState<AppUrlState>(() =>
    readCurrentUrlState()
  );

  useEffect(() => {
    const onPopState = () => {
      setUrlState(readCurrentUrlState());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const updateUrlState = useCallback(
    (
      updater: Partial<AppUrlState> | ((prev: AppUrlState) => AppUrlState),
      options: { replace?: boolean } = {}
    ) => {
      setUrlState((prev) => {
        const next =
          typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
        const nextUrl = buildAppUrl(next);
        const currentUrl =
          window.location.pathname + window.location.search;
        if (nextUrl !== currentUrl) {
          if (options.replace) {
            window.history.replaceState(null, '', nextUrl);
          } else {
            window.history.pushState(null, '', nextUrl);
          }
        }
        return next;
      });
    },
    []
  );

  return { urlState, updateUrlState };
}
