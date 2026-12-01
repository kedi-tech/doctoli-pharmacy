import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { authApi, onSessionLost } from '@/api/client';
import type { CounterSession as Session } from '@doctoli/domain/counter-session';

type SessionContextValue = {
  session: Session | null;
  /** True until the persisted session has been read off the Keystore. */
  loading: boolean;
  setSession: (session: Session | null) => void;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    authApi
      .restoreSession()
      .then((restored) => {
        if (!cancelled) setSession(restored);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Refresh refused or the counter sat idle past its 60 minutes: sign in again.
  useEffect(() => onSessionLost(() => setSession(null)), []);

  const signOut = useCallback(async () => {
    await authApi.signOut();
    setSession(null);
  }, []);

  const value = useMemo(
    () => ({ session, loading, setSession, signOut }),
    [session, loading, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside a SessionProvider');
  return value;
}
