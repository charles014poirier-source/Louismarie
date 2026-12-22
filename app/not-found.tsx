import Link from 'next/link';
import PageHeader from '@/components/PageHeader';
import Section from '@/components/Section';
import SiteShell from '@/components/SiteShell';

// Page servie pour toute adresse inconnue. Elle porte elle-même la coquille du site :
// posée à la racine de `app/`, elle ne dépend d'aucun groupe de routes.
export default function NotFound() {
  return (
    <SiteShell>
      <PageHeader
        title="Page introuvable"
        description="Cette page n’existe pas ou a été déplacée."
      />

      <Section>
        <div className="py-16 lg:py-24">
          <Link
            href="/"
            className="inline-flex items-center gap-3 rounded-full border border-lma-gold/50 px-8 py-3 text-sm font-bold uppercase tracking-wider text-lma-gold transition-colors hover:border-lma-gold hover:bg-lma-gold/10"
          >
            Retour à l’accueil
          </Link>
        </div>
      </Section>
    </SiteShell>
  );
}
