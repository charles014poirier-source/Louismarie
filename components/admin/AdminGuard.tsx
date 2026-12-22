'use client';

import { useEffect, type ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAdminSession } from '@/lib/admin/session';

// Écran d'accueil de l'espace d'administration : ne laisse entrer qu'une session valide,
// portant un rôle connu.
//
// Sur un site statique, cette barrière est une commodité, pas une sécurité : elle vit dans
// le navigateur. Les données restent protégées par les politiques RLS de Supabase.
export function AdminGuard({ children }: { children: ReactNode }) {
  const { status, session } = useAdminSession();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (status === 'signed-out') {
      router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
      return;
    }
    if (status === 'signed-in' && !session?.role) {
      router.replace('/admin/login?raison=sans-role');
    }
  }, [status, session, pathname, router]);

  if (status !== 'signed-in' || !session?.role) {
    return (
      <p role="status" className="px-4 py-10 text-center text-sm text-zinc-500">
        Vérification de la session…
      </p>
    );
  }

  return <>{children}</>;
}
