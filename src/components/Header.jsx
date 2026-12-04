import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import companyLogo from "../assets/can-logo-outline.svg";
import { isSupabaseConfigured } from "../lib/supabaseConfig.js";
import { getSupabase } from "../lib/supabaseClient.js";
import ChristmasGarland from "./ChristmasGarland.jsx";

export default function Header({ admin = false }) {
  const [session, setSession] = useState(null);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;

    let alive = true;
    let subscription = null;

    async function initializeAuth() {
      try {
        const client = await getSupabase();
        if (!alive || !client) return;

        const { data, error } = await client.auth.getSession();
        if (alive) setSession(error ? null : data.session);

        const { data: authListener } = client.auth.onAuthStateChange(
          (_event, nextSession) => {
            if (alive) setSession(nextSession);
          },
        );

        subscription = authListener.subscription;
        if (!alive) subscription.unsubscribe();
      } catch (error) {
        console.error("Não foi possível inicializar a autenticação:", error);
      }
    }

    initializeAuth();

    return () => {
      alive = false;
      subscription?.unsubscribe();
    };
  }, []);

  useEffect(() => {
    let alive = true;

    async function verifyAdmin() {
      if (!isSupabaseConfigured || !session?.user?.id) {
        setIsAuthorizedAdmin(false);
        return;
      }

      try {
        const client = await getSupabase();
        if (!alive || !client) return;

        const { data, error } = await client
          .from("catalog_admins")
          .select("user_id")
          .eq("user_id", session.user.id)
          .maybeSingle();

        if (alive) setIsAuthorizedAdmin(!error && Boolean(data));
      } catch (error) {
        console.error("Não foi possível verificar o acesso administrativo:", error);
        if (alive) setIsAuthorizedAdmin(false);
      }
    }

    verifyAdmin();

    return () => {
      alive = false;
    };
  }, [session]);

  return (
    <header className="site-header">
      <ChristmasGarland />
      <Link to="/" className="brand">
        <img className="brand-logo" src={companyLogo} alt="CAN Group" />
        <span>
          <strong>CAN GROUP</strong>
          <small>IMPRESSÃO 3D · PERSONALIZADOS</small>
        </span>
      </Link>
      <nav>
        {admin && (
          <>
            <Link className="text-link" to="/adm/resultado">Resultado CAN ↗</Link>
            <Link className="text-link" to="/adm/infinitepay">InfinitePay ↗</Link>
            <Link className="text-link" to="/">Ver catálogo ↗</Link>
          </>
        )}
        {!admin && isAuthorizedAdmin && (
          <Link className="text-link" to="/adm/painel">Área administrativa ↗</Link>
        )}
      </nav>
    </header>
  );
}
