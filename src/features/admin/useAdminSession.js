import { useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase.js';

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
      currentUserIdRef.current = userId;
      setSession(nextSession);

      if (!userId || !isSupabaseConfigured || !supabase) {
        setStatus('unauthenticated');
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
        setStatus(!error && Boolean(data) ? 'authorized' : 'denied');
      } catch {
        if (active && requestId === requestIdRef.current) setStatus('denied');
      }
    }

    if (!isSupabaseConfigured || !supabase) {
      setStatus('denied');
      return () => { active = false; };
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (
        event === 'TOKEN_REFRESHED' &&
        nextSession?.user?.id &&
        nextSession.user.id === currentUserIdRef.current
      ) {
        setSession(nextSession);
        return;
      }

      queueMicrotask(() => {
        if (active) void verifyAdmin(nextSession);
      });
    });

    supabase.auth.getSession()
      .then(({ data, error }) => verifyAdmin(error ? null : data.session))
      .catch(() => verifyAdmin(null));

    return () => {
      active = false;
      requestIdRef.current += 1;
      subscription.unsubscribe();
    };
  }, []);

  return { status, session, isAdmin: status === 'authorized' };
}
