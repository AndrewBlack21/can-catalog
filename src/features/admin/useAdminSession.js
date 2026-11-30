import { useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase.js';
import { cacheAdmin, clearCachedAdmin, getCachedAdmin } from './adminSessionCache.js';

export default function useAdminSession() {
  const [status, setStatus] = useState('checking');
  const [session, setSession] = useState(null);
  const requestIdRef = useRef(0);
  const currentUserIdRef = useRef(null);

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

      // A browser-tab restore can remount React. Reuse a recent admin check,
      // but always rely on Supabase RLS for authorization of protected data.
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

      if (event === 'SIGNED_OUT' || !nextUserId) clearCachedAdmin();

      // INITIAL_SESSION is the single source of truth on startup. Avoid a
      // parallel getSession() call, which caused duplicate permission checks.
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
