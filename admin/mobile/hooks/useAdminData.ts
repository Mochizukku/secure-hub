import { useCallback, useEffect, useRef, useState } from 'react';
import { getAdminApiBaseUrl, isUnauthorized, logout } from '../api/client';

/**
 * Loads admin data and reloads it when `fetcher` changes, so pass a stable function.
 * A 401/403 clears the token and returns to sign-in. On any other failure the
 * last good data stays visible beside the error.
 */
export function useAdminData<T>(fetcher: () => Promise<T>, onSignedOut: () => void) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const result = await fetcher();
      if (id !== latest.current) return;
      setData(result);
      setError('');
    } catch (e) {
      if (id !== latest.current) return;
      if (isUnauthorized(e)) {
        await logout().catch(() => undefined);
        onSignedOut();
        return;
      }
      setError(`Admin server unavailable: ${getAdminApiBaseUrl()}`);
    }
    if (id === latest.current) setLoading(false);
  }, [fetcher, onSignedOut]);

  useEffect(() => {
    reload();
    // Ignore responses that arrive after a newer request or unmount.
    return () => { latest.current += 1; };
  }, [reload]);

  return { data, error, loading, reload, setData };
}
