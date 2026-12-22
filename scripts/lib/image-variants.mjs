// Préparation des images sources, partagée par le pipeline statique
// (`optimize-images.mjs`) et la migration vers Supabase Storage (`migrate-images.ts`).
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

// Largeurs générées, limitées à la largeur de l'original (jamais d'agrandissement).
// À garder aligné avec `images.deviceSizes` / `images.imageSizes` de next.config.js.
export const WIDTHS = [96, 192, 320, 480, 640, 960, 1280, 1920, 2560];

// Recadrages appliqués avant génération : marges à retirer de chaque bord, en fractions
// des dimensions de l'original (même convention que `inset` en CSS).
// Elles entrent dans le calcul de l'empreinte : les modifier change le nom des fichiers produits.
export const CROPS = {
  // Photo d'un monitor de tournage : on ne garde que l'image du film, sans les habillages de la caméra.
  'cinema/cinema-plateau.jpg': { top: 0.285, bottom: 0.343 },
};

export async function listImages(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await listImages(path.join(dir, entry.name), rel)));
    } else if (/\.(jpe?g|png|webp|avif|tiff?)$/i.test(entry.name)) {
      files.push(rel);
    }
  }
  return files.sort();
}

// Oriente l'image, applique le recadrage éventuel, puis décrit le résultat.
// `input` accepte un chemin de fichier ou un tampon.
export async function prepareImage(input, rel) {
  const crop = CROPS[rel];
  const source = Buffer.isBuffer(input) ? input : await readFile(input);
  const hash = createHash('sha1')
    .update(source)
    .update(crop ? JSON.stringify(crop) : '')
    .digest('hex')
    .slice(0, 8);

  let image = sharp(source, { failOn: 'none' }).rotate();
  const meta = await image.metadata();
  const needsOrientation = Boolean(meta.orientation && meta.orientation >= 5);

  if (needsOrientation || crop) {
    // Passe intermédiaire sans perte : on fixe l'orientation puis on recadre.
    const oriented = await image.png().toBuffer({ resolveWithObject: true });
    const full = oriented.info;
    const left = crop?.left ?? 0;
    const right = crop?.right ?? 0;
    const top = crop?.top ?? 0;
    const bottom = crop?.bottom ?? 0;
    const box = {
      left: Math.round(left * full.width),
      top: Math.round(top * full.height),
      width: Math.round((1 - left - right) * full.width),
      height: Math.round((1 - top - bottom) * full.height),
    };

    image = sharp(oriented.data).extract(box);
    meta.width = box.width;
    meta.height = box.height;
  }

  const widths = [...new Set([...WIDTHS.filter((w) => w <= meta.width), meta.width])];
  return { image, meta, widths, hash };
}

// Encode une variante WebP (qualité 80, même réglage que le pipeline statique).
export async function renderVariant(image, width) {
  return image
    .clone()
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 80, effort: 5 })
    .toBuffer();
}
