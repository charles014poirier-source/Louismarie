'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { getAdminClient } from '@/lib/admin/client';
import { readRole, type AdminRole } from '@/lib/admin/roles';

type Status = 'checking' | 'signed-out' | 'signed-in';

interface AdminSession {
  user: User;
  role: AdminRole | null;
}

interface AdminSessionContextValue {
  status: Status;
  session: AdminSession | null;
  /** Connecte le compte. Retourne un message d'erreur en français, ou `null` si c'est réussi. */
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AdminSessionContext = createContext<AdminSessionContextValue | null>(null);

// Réponses du service d'authentification, traduites pour l'utilisateur.
function signInError(status: number | undefined, message: string): string {
  if (status === 400 || status === 401) return 'Adresse e-mail ou mot de passe incorrect.';
  if (status === 403) return 'Ce compte n’est pas encore confirmé : ouvrez le lien reçu par e-mail.';
  if (status === 422) return 'Adresse e-mail ou mot de passe invalide.';
  if (status === 429) return 'Trop de tentatives : patientez quelques instants avant de réessayer.';
  if (/fetch|network|failed/i.test(message)) return 'Connexion impossible : vérifiez votre accès à Internet.';
  return 'Connexion impossible. Si le problème persiste, réinitialisez votre mot de passe.';
}

export function AdminProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('checking');
  const [session, setSession] = useState<AdminSession | null>(null);
  const alive = useRef(true);

  // Valide la session auprès du serveur : ce qui est stocké dans le navigateur peut être périmé.
  const refresh = useCallback(async () => {
    const { data, error } = await getAdminClient().auth.getUser();
    if (!alive.current) return;
    if (error || !data.user) {
      setSession(null);
      setStatus('signed-out');
      return;
    }
    setSession({ user: data.user, role: readRole(data.user) });
    setStatus('signed-in');
  }, []);

  useEffect(() => {
    alive.current = true;
    const client = getAdminClient();

    // Une session déjà ouverte (cookie du navigateur) est revalidée avant tout affichage.
    client.auth
      .getSession()
      .then(({ data }) => {
        if (!alive.current) return;
        if (!data.session) setStatus('signed-out');
        else refresh();
      })
      .catch(() => {
        if (alive.current) setStatus('signed-out');
      });

    const { data: listener } = client.auth.onAuthStateChange((event) => {
      if (!alive.current) return;
      if (event === 'SIGNED_OUT') {
        setSession(null);
        setStatus('signed-out');
        return;
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' || event === 'PASSWORD_RECOVERY') {
        refresh();
      }
    });

    return () => {
      alive.current = false;
      listener.subscription.unsubscribe();
    };
  }, [refresh]);

  const value = useMemo<AdminSessionContextValue>(
    () => ({
      status,
      session,
      async signIn(email, password) {
        const { error } = await getAdminClient().auth.signInWithPassword({ email, password });
        if (error) return signInError(error.status, error.message);
        await refresh();
        return null;
      },
      async signOut() {
        await getAdminClient().auth.signOut();
      },
    }),
    [status, session, refresh],
  );

  return <AdminSessionContext.Provider value={value}>{children}</AdminSessionContext.Provider>;
}

export function useAdminSession(): AdminSessionContextValue {
  const context = useContext(AdminSessionContext);
  if (!context) throw new Error('useAdminSession doit être utilisé à l’intérieur de AdminProvider.');
  return context;
}
