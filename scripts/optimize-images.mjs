// Génère les variantes WebP des images de `assets/images/` dans `public/img/`
// et le manifeste lu par le loader de next/image (`lib/image-loader.js`).
//
// Lancé automatiquement avant `next dev` et `next build` (script `prebuild`, via
// `scripts/build-content.mjs`) tant que le contenu statique est la source du site.
// Les originaux restent hors de `public/` : seules les variantes optimisées sont publiées.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { listImages, prepareImage, renderVariant } from './lib/image-variants.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const SOURCE_DIR = path.join(ROOT, 'assets/images');
const OUTPUT_DIR = path.join(ROOT, 'public/img');
const MANIFEST_FILE = path.join(ROOT, 'data/image-manifest.json');
const OG_SOURCE = 'portraits/portrait-mer.jpg';
const OG_FILE = path.join(ROOT, 'public/og.jpg');

async function optimize(rel, manifest) {
  const { image, meta, widths, hash } = await prepareImage(path.join(SOURCE_DIR, rel), rel);
  const base = `/img/${rel.replace(/\.[^.]+$/, '')}-${hash}`;
  const outDir = path.join(OUTPUT_DIR, path.dirname(rel));
  await mkdir(outDir, { recursive: true });

  for (const width of widths) {
    await writeFile(path.join(ROOT, 'public', `${base}-${width}.webp`), await renderVariant(image, width));
  }

  manifest[`/images/${rel}`] = {
    base,
    width: meta.width,
    height: meta.height,
    widths,
  };
}

async function buildOpenGraphImage() {
  await sharp(path.join(SOURCE_DIR, OG_SOURCE))
    .rotate()
    .resize(1200, 630, { fit: 'cover', position: sharp.gravity.north })
    .jpeg({ quality: 85, mozjpeg: true })
    .toFile(OG_FILE);
}

async function main() {
  await rm(OUTPUT_DIR, { recursive: true, force: true });
  const manifest = {};
  const files = await listImages(SOURCE_DIR);

  for (const rel of files) {
    try {
      await optimize(rel, manifest);
    } catch (error) {
      console.error(`[images] Impossible de traiter ${rel} :`, error.message);
      process.exitCode = 1;
    }
  }

  await buildOpenGraphImage();
  await writeFile(MANIFEST_FILE, JSON.stringify(manifest, null, 2) + '\n');

  const variants = Object.values(manifest).reduce((sum, entry) => sum + entry.widths.length, 0);
  console.log(`[images] ${Object.keys(manifest).length} images, ${variants} variantes WebP générées.`);
}

main().catch((error) => {
  console.error('[images] Échec de la génération :', error);
  process.exitCode = 1;
});
