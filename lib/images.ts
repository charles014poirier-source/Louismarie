import manifest from '@/data/image-manifest.json';

export interface ImageInfo {
  /** Chemin des variantes, sans la largeur ni l'extension : `${base}-640.webp`. */
  base: string;
  /** Dimensions de l'original, après orientation et recadrage éventuels. */
  width: number;
  height: number;
  /** Largeurs disponibles, croissantes. */
  widths: number[];
}

const entries = manifest as Record<string, ImageInfo>;

/** Dimensions et variantes d'une image de `assets/images/`, générées par `scripts/optimize-images.mjs`. */
export function imageInfo(src: string): ImageInfo | undefined {
  return entries[src];
}

/**
 * Plus grande variante d'une image, pour un affichage à la taille d'origine.
 * À utiliser dans une balise `<img>` simple (sans srcset) : la taille intrinsèque affichée
 * est alors exactement celle du fichier.
 */
export function largestVariant(info: ImageInfo): string {
  return `${info.base}-${info.widths[info.widths.length - 1]}.webp`;
}
