// Loader `next/image` pour l'export statique.
//
// Le site est exporté en fichiers statiques : l'optimisation d'images de Next n'est pas
// disponible. `scripts/optimize-images.mjs` génère à l'avance plusieurs largeurs en WebP
// et décrit celles-ci dans `data/image-manifest.json`. Ce loader choisit, pour la largeur
// demandée, la variante générée la plus proche (sans monter au-dessus de l'original).
import manifest from '../data/image-manifest.json';

export default function imageLoader({ src, width }) {
  const entry = manifest[src];
  if (!entry) return src;

  const available = entry.widths;
  const matching = available.find((candidate) => candidate >= width);
  return `${entry.base}-${matching ?? available[available.length - 1]}.webp`;
}
