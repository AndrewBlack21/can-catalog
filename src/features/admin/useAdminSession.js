import { useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase.js';
import {
  cacheAdmin,
  clearCachedAdmin,
  getCachedAdmin,
  getCachedAdminUserId,
} from './adminSessionCache.js';

export default function useAdminSession() {
  const [status, setStatus] = useState(() => (
    getCachedAdminUserId() ? 'authorized' : 'checking'
  ));
  const [session, setSession] = useState(null);
  const requestIdRef = useRef(0);
  const currentUserIdRef = useRef(getCachedAdminUserId());

  useEffect(() => {
    let active = true;

    async function verifyAdmin(nextSession) {
      const requestId = ++requestIdRef.current;
      const userId = nextSession?.user?.id || null;
      const previousUserId = currentUserIdRef.current;
      currentUserIdRef.current = userId;
      setSession(nextSession);

      if (!userId || !isSupabaseConfigured || !supabase) {
        clearCachedAdmin();
        setStatus('unauthenticated');
        return;
      }

      if (previousUserId && previousUserId !== userId) clearCachedAdmin();

      // A previously authorized browser session remains mounted while Supabase
      // restores/refreshes auth. RLS still protects all database operations.
      if (getCachedAdmin(userId)) {
        setStatus('authorized');
        return;
      }

      setStatus('checking');
      try {
        const { data, error } = await supabase
          .from('catalog_admins')
          .select('user_id')
          .eq('user_id', userId)
          .maybeSingle();

        if (!active || requestId !== requestIdRef.current) return;

        if (!error && data) {
          cacheAdmin(userId);
          setStatus('authorized');
        } else {
          clearCachedAdmin();
          setStatus('denied');
        }
      } catch {
        if (active && requestId === requestIdRef.current) {
          clearCachedAdmin();
          setStatus('denied');
        }
      }
    }

    if (!isSupabaseConfigured || !supabase) {
      setStatus('denied');
      return () => { active = false; };
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      const nextUserId = nextSession?.user?.id || null;

      if (event === 'TOKEN_REFRESHED' && nextUserId === currentUserIdRef.current) {
        setSession(nextSession);
        return;
      }

      if (event === 'SIGNED_OUT' || (event === 'INITIAL_SESSION' && !nextUserId)) {
        clearCachedAdmin();
      }

      queueMicrotask(() => {
        if (active) void verifyAdmin(nextSession);
      });
    });

    return () => {
      active = false;
      requestIdRef.current += 1;
      subscription.unsubscribe();
    };
  }, []);

  return { status, session, isAdmin: status === 'authorized' };
}
