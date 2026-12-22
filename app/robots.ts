import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site';

// Export statique : le fichier robots.txt est généré au build.
export const dynamic = 'force-static';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // L'espace d'administration n'a rien à faire dans un moteur de recherche.
      disallow: ['/admin'],
    },
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
