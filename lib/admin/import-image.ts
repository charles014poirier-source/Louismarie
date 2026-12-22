// Import d'une nouvelle photographie depuis l'administration.
//
// Tout se passe dans le navigateur, avant la moindre écriture : l'image est décodée, réduite
// en variantes (les mêmes largeurs que le pipeline du site, jusqu'à 2560 px), compressée en
// WebP (JPEG sur les navigateurs qui ne savent pas encoder du WebP), et présentée en aperçu.
// Ce n'est qu'après validation que les fichiers partent vers le bucket privé, puis que la
// ligne `images` est écrite — et seulement si tous les fichiers sont en place.
//
// Les règles de la base, vérifiées par des essais le 17 décembre 2026 : `format` vaut
// `webp` ou `jpeg` ; 1 à 16 variantes, aucune au-delà de la largeur déclarée, la plus grande
// largeur déclarée obligatoirement présente ; alt ≤ 250, caption ≤ 200 ; focus « xx% yy% ».

import { variantFileName, variantRuleProblem } from '@/lib/content/storage';

// Mêmes largeurs que scripts/lib/image-variants.mjs (pipeline du site).
export const IMPORT_WIDTHS = [96, 192, 320, 480, 640, 960, 1280, 1920, 2560];
/** Plus grande variante conservée : au-delà, l'original est réduit (le site ne sert jamais plus large). */
export const IMPORT_CEILING = 2560;
export const IMPORT_MAX_BYTES = 25 * 1024 * 1024;
export const IMPORT_TYPES: Record<string, string> = { 'image/jpeg': 'JPEG', 'image/png': 'PNG', 'image/webp': 'WebP', 'image/avif': 'AVIF' };
export const IMPORT_QUALITY = 0.8;
export const ALT_MAX = 250;
export const CAPTION_MAX = 200;

export type VariantFile = { width: number; name: string; blob: Blob; bytes: number };
export interface PreparedImage {
  /** Dimensions déclarées : celles de la plus grande variante, telles qu'encodées. */
  width: number;
  height: number;
  files: VariantFile[];
  /** `webp` ou `jpeg` : ce que la base accepte. */
  format: 'webp' | 'jpeg';
  mime: string;
  bytes: number;
  /** Aperçu de la plus grande variante, à révoquer (`URL.revokeObjectURL`) après usage. */
  previewUrl: string;
  /** Nom du fichier d'origine, conservé en base. */
  previewName: string;
}

/** Largeurs des variantes d'une image : celles du pipeline, puis sa largeur plafonnée. */
export function planWidths(width: number): number[] {
  const top = Math.max(1, Math.min(width, IMPORT_CEILING));
  return [...new Set([...IMPORT_WIDTHS.filter((candidate) => candidate <= top), top])];
}

/** Format déclaré à la base, selon ce que le navigateur sait encoder. */
export function formatFor(mime: string): 'webp' | 'jpeg' {
  return mime === 'image/webp' ? 'webp' : 'jpeg';
}

/** Ce qui est refusé d'emblée, en clair. */
export function importProblem(file: { type?: string; size: number }): string | null {
  if (!file.type || !(file.type in IMPORT_TYPES)) return 'Format non pris en charge : choisir un fichier JPEG, PNG, WebP ou AVIF.';
  if (file.size > IMPORT_MAX_BYTES) return `Fichier trop volumineux (${(file.size / 1024 / 1024).toFixed(0)} Mo) : 25 Mo au maximum.`;
  if (file.size === 0) return 'Le fichier est vide.';
  return null;
}

/** Nom de fichier conservé en base : sans chemin, raisonnablement court. */
export function baseName(name: string): string {
  const cleaned = name.split(/[\\/]/).pop() ?? 'image';
  return cleaned.slice(0, 200) || 'image';
}

/** Ligne `images` d'une image importée, avant les textes saisis. */
export function importedRow(id: string, folder: string, prepared: PreparedImage, texts: { alt: string | null; caption: string | null; focus: string }) {
  const widths = prepared.files.map((file) => file.width);
  const problem = variantRuleProblem(widths, prepared.width);
  if (problem) throw new Error(`Variantes incohérentes : ${problem}.`);
  return {
    id,
    storage_folder: folder,
    file_name: baseName(prepared.previewName),
    width: prepared.width,
    height: prepared.height,
    variants: widths,
    format: prepared.format,
    alt: texts.alt,
    caption: texts.caption,
    focus: texts.focus,
  };
}

/** Un refus du bucket ou de la base, en clair. Le message technique n'est jamais montré. */
export function describeStorageError(error: { statusCode?: unknown; code?: string; message: string }): string {
  const status = String(error.statusCode ?? error.code ?? '');
  const text = error.message ?? '';
  if (/row-level security|policy|permission/i.test(text) || status === '403') return 'Votre compte n’est pas autorisé à déposer des images dans la médiathèque.';
  if (/already exists|Duplicate/i.test(text) || status === '409') return 'Un fichier de ce nom existe déjà : aucun fichier n’est jamais écrasé. Réessayer.';
  if (/too large|Payload too large|Entity too large/i.test(text) || status === '413') return 'Envoi trop volumineux pour le service : choisir une image plus légère.';
  if (/bucket not found|NoSuchBucket/i.test(text)) return 'La médiathèque n’est pas disponible : prévenir l’administrateur technique.';
  if (/fetch|network|Failed|Load failed/i.test(text)) return 'Connexion impossible : vérifiez votre accès à Internet, puis réessayez.';
  return 'L’envoi a été refusé. Réessayer ; si cela persiste, prévenir l’administrateur technique.';
}

// ---- Partie propre au navigateur -------------------------------------------------------------------------------

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  dispose: () => void;
}

// Décodage par <img> : c'est le chemin qui applique le plus sûrement l'orientation EXIF.
async function decode(blob: Blob): Promise<Decoded> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.decoding = 'async';
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('Image illisible : le fichier est sans doute abîmé, ou dans un format non pris en charge (HEIC, par exemple).');
  }
  if (!image.naturalWidth || !image.naturalHeight) {
    URL.revokeObjectURL(url);
    throw new Error('Image illisible : dimensions nulles.');
  }
  return { source: image, width: image.naturalWidth, height: image.naturalHeight, dispose: () => URL.revokeObjectURL(url) };
}

function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function draw(source: CanvasImageSource, width: number, height: number, opaque: boolean): HTMLCanvasElement {
  const canvas = canvasOf(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Compression impossible dans ce navigateur.');
  if (opaque) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
  }
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

// Réduire par étapes (deux par étape au plus) : les réductions brutales font des escaliers.
function scaled(source: CanvasImageSource, from: { width: number; height: number }, width: number, height: number, opaque: boolean): HTMLCanvasElement {
  let current = source;
  let size = from;
  while (size.width / 2 >= width && size.height / 2 >= height) {
    const step = draw(current, Math.max(width, Math.round(size.width / 2)), Math.max(height, Math.round(size.height / 2)), opaque);
    current = step;
    size = { width: step.width, height: step.height };
  }
  return draw(current, width, height, opaque);
}

function toBlob(canvas: HTMLCanvasElement, mime: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Compression impossible dans ce navigateur.'))), mime, IMPORT_QUALITY);
  });
}

let encoder: Promise<'image/webp' | 'image/jpeg'> | null = null;

// Ce que ce navigateur sait encoder : WebP partout où il le peut, JPEG sinon (la base accepte
// les deux, et le build du site ne sert que du WebP).
function encoderMime(): Promise<'image/webp' | 'image/jpeg'> {
  if (!encoder) {
    encoder = toBlob(canvasOf(1, 1), 'image/webp')
      .then((blob) => (blob.type === 'image/webp' ? ('image/webp' as const) : ('image/jpeg' as const)))
      .catch(() => 'image/jpeg' as const);
  }
  return encoder;
}

/** Prépare une image : variantes compressées, dimensions, aperçu. N'écrit rien. */
export async function prepareImage(
  file: File,
  onProgress?: (done: number, total: number) => void,
): Promise<PreparedImage> {
  const problem = importProblem(file);
  if (problem) throw new Error(problem);
  const mime = await encoderMime();
  const opaque = mime === 'image/jpeg';
  const decoded = await decode(file);
  try {
    const widths = planWidths(decoded.width);
    const files: VariantFile[] = [];
    for (const [index, width] of widths.entries()) {
      const height = Math.max(1, Math.round((decoded.height * width) / decoded.width));
      const canvas = scaled(decoded.source, decoded, width, height, opaque);
      const blob = await toBlob(canvas, mime);
      files.push({ width, name: variantFileName(width, 1, formatFor(mime)), blob, bytes: blob.size });
      onProgress?.(index + 1, widths.length);
    }
    // Les dimensions déclarées sont lues sur le fichier réellement encodé.
    const largest = await decode(files[files.length - 1].blob);
    try {
      return {
        width: largest.width,
        height: largest.height,
        files,
        format: formatFor(mime),
        mime,
        bytes: files.reduce((sum, entry) => sum + entry.bytes, 0),
        previewUrl: URL.createObjectURL(files[files.length - 1].blob),
        previewName: file.name,
      };
    } finally {
      largest.dispose();
    }
  } finally {
    decoded.dispose();
  }
}
