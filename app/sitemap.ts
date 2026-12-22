import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site';

// Export statique : le plan de site est généré au build.
export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const routes = ['', '/cinema', '/theatre', '/musique', '/photos', '/infos'];

  return routes.map((route) => ({
    url: `${siteUrl}${route}`,
    changeFrequency: 'monthly',
    priority: route === '' ? 1 : 0.8,
  }));
}
