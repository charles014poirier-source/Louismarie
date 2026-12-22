import type { Metadata } from 'next';
import { AdminProvider } from '@/lib/admin/session';

// Espace d'administration : hors de la coquille du site public (ni en-tête ni pied de page),
// jamais référencé par les moteurs de recherche, avec son propre fond clair.
export const metadata: Metadata = {
  title: 'Administration',
  description: 'Espace réservé à la gestion du site.',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AdminProvider>
      <div className="min-h-dvh bg-zinc-100 text-zinc-900">{children}</div>
    </AdminProvider>
  );
}
