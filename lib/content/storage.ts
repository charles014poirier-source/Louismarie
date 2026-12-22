// Convention de rangement des médias dans le bucket privé `media`.
//
// Une image occupe un dossier ; chaque variante est un objet nommé par sa largeur.
// Le bucket étant privé, rien n'est adressable par une URL permanente : le build télécharge
// les variantes avec le SDK, l'administration les affiche par des adresses signées à durée
// limitée.

export const MEDIA_BUCKET = 'media';

/** Mise au point neutre d'une image qui n'en déclare pas : le centre. */
export const DEFAULT_FOCUS = '50% 50%';

/**
 * Règle de la base sur `images.variants` (migration `allow_original_image_variant_widths`) :
 * toute largeur entière de 1 à 8192, 16 variantes au plus, aucune au-delà de la largeur
 * déclarée, et la plus grande largeur déclarée doit en faire partie. La largeur d'origine
 * d'une image est donc conservée telle quelle ; rien n'est jamais agrandi.
 */
export const MAX_VARIANT_WIDTH = 8192;
export const MAX_VARIANTS = 16;

/**
 * Dossier d'une image dans le bucket : `images/<identifiant de la ligne>`. La base l'impose
 * (contrainte de contrôle sur `images.storage_folder`) : l'identifiant est donc choisi avant
 * l'insertion, voir `imageIdFor`.
 */
export function imageStorageFolder(imageId: string): string {
  return `images/${imageId}`;
}

/**
 * Nom d'un fichier de variante dans son dossier. La première version d'une largeur s'appelle
 * `w<largeur>.<format>` ; lorsqu'un contenu différent doit prendre sa place, l'ancien fichier
 * n'est jamais écrasé : le nouveau reçoit un chemin versionné, `w<largeur>-v<version>.<format>`.
 * La version la plus élevée est celle en service.
 */
export function variantFileName(width: number, version = 1, format = 'webp'): string {
  return `w${width}${version > 1 ? `-v${version}` : ''}.${format}`;
}

/** Chemin complet d'une variante, dans le bucket. */
export function variantObjectPath(storageFolder: string, width: number, version = 1, format = 'webp'): string {
  return `${storageFolder}/${variantFileName(width, version, format)}`;
}

/** Objet de l'original, quand il est conservé : `images/<identifiant>/original.<extension>`. */
export function originalObjectPath(storageFolder: string, extension: string): string {
  return `${storageFolder}/original.${extension.replace(/^\./, '').toLowerCase()}`;
}

// `w<largeur>.<format>` ou `w<largeur>-v<version>.<format>`.
const VARIANT_NAME = /^w(\d+)(?:-v(\d+))?\.([a-z0-9]+)$/;

/** Largeur et version d'un nom de fichier de variante ; `null` pour tout autre fichier. */
export function parseVariantFileName(name: string): { width: number; version: number; format: string } | null {
  const match = name.match(VARIANT_NAME);
  if (!match) return null;
  return { width: Number(match[1]), version: match[2] ? Number(match[2]) : 1, format: match[3] };
}

/** Prochain numéro de version libre pour une largeur, dans un dossier. */
export function nextVariantVersion(names: string[], width: number): number {
  let latest = 0;
  for (const name of names) {
    const parsed = parseVariantFileName(name);
    if (parsed && parsed.width === width && parsed.version > latest) latest = parsed.version;
  }
  return latest + 1;
}

/**
 * Fichier en service de chaque largeur d'un dossier : la version la plus élevée. C'est la
 * liste du dossier qui fait foi, jamais un nom supposé — un remplacement laisse l'ancien
 * fichier en place à côté du nouveau.
 */
export function currentVariantFiles(names: string[], format = 'webp'): Map<number, string> {
  const files = new Map<number, { name: string; version: number }>();
  for (const name of names) {
    const parsed = parseVariantFileName(name);
    if (!parsed || parsed.format !== format) continue;
    const known = files.get(parsed.width);
    if (!known || parsed.version > known.version) files.set(parsed.width, { name, version: parsed.version });
  }
  // Par largeur croissante, quel que soit l'ordre du dossier.
  return new Map([...files].sort(([a], [b]) => a - b).map(([width, file]) => [width, file.name]));
}

/** Ce qu'une liste de variantes doit respecter, ou `null` si elle convient. */
export function variantRuleProblem(widths: number[], declaredWidth: number): string | null {
  if (widths.length === 0) return 'aucune variante';
  if (widths.length > MAX_VARIANTS) return `${widths.length} variantes, ${MAX_VARIANTS} au plus`;
  for (const width of widths) {
    if (!Number.isInteger(width) || width <= 0) return `largeur ${width} non entière ou nulle`;
    if (width > MAX_VARIANT_WIDTH) return `largeur ${width} au-delà de ${MAX_VARIANT_WIDTH}`;
    if (width > declaredWidth) return `variante de ${width} px au-delà de la largeur déclarée (${declaredWidth})`;
  }
  if (Math.max(...widths) !== declaredWidth) return `la plus grande largeur déclarée (${declaredWidth}) doit figurer parmi les variantes`;
  return null;
}
