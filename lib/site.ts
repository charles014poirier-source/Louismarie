// Lu par les pages publiques. `data/content.ts` est généré au build : il exporte le contenu
// statique, ou l'instantané tiré de Supabase selon le mode.
import profile from '@/data/content';

// Adresse publique du site : celle du contenu. `NEXT_PUBLIC_SITE_URL` la remplace,
// pour changer de domaine sans rééditer le contenu.
export const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? profile.siteUrl).replace(/\/+$/, '');

export const siteTitle = profile.seo.defaultTitle;
export const siteDescription = profile.seo.defaultDescription;

/** Titre et description d'une page depuis le référencement du contenu ; valeurs par défaut sinon. */
export function pageMetadata(slug: string): { title: string; description: string } {
  const page = profile.seo.pages.find((entry) => entry.slug === slug);
  return {
    title: page?.title || siteTitle,
    description: page?.description || siteDescription,
  };
}
