import type { User } from '@supabase/supabase-js';

export type AdminRole = 'admin' | 'publisher';

/** Rôle du compte, posé à la main dans `app_metadata` depuis le tableau de bord Supabase. */
export function readRole(user: User | null | undefined): AdminRole | null {
  const role = user?.app_metadata?.role;
  return role === 'admin' || role === 'publisher' ? role : null;
}

export const ROLE_LABEL: Record<AdminRole, string> = {
  admin: 'Administrateur',
  publisher: 'Lecture seule',
};

export interface Permissions {
  /** Modifier les contenus et les images. */
  edit: boolean;
  /** Lire les messages reçus par le formulaire de contact. */
  readMessages: boolean;
  /** Demander la mise en ligne. */
  publish: boolean;
}

// Le rôle « publisher » est réservé au build : il lit le contenu et la médiathèque, rien d'autre.
export function permissions(role: AdminRole | null): Permissions {
  return {
    edit: role === 'admin',
    readMessages: role === 'admin',
    publish: role === 'admin',
  };
}
