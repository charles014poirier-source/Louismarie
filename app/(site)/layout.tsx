import SiteShell from '@/components/SiteShell';

// Pages publiques du site : elles partagent l'en-tête de navigation et le pied de page.
// L'espace d'administration (`app/admin`) n'entre pas dans ce groupe.
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <SiteShell>{children}</SiteShell>;
}
