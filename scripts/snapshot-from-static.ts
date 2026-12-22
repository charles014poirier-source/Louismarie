// Aperçu local du mode Supabase, sans connexion : le contenu statique est exprimé en lignes
// comme le ferait la migration, puis reconstruit par le mapping réel. Le site obtenu est
// celui que produirait la base une fois migrée, avec les mêmes composants et le même code.
//
// Utilisation : CONTENT_SOURCE=preview npm run build
import path from 'node:path';
import { rename, writeFile } from 'node:fs/promises';
import profile from '@/data/profile';
import { buildProfile } from '@/lib/content/build-profile';
import { selectPublished } from '@/lib/content/public-subset';
import { checkProfile } from '@/lib/content/shape';
import { staticTables, withStaticFallbacks } from '@/lib/content/static-tables';
import { validatePublicContent } from '@/lib/content/validate';
import { writeSnapshot } from './lib/snapshot';
import { ROOT } from './lib/supabase-script';

const MANIFEST_FILE = path.join(ROOT, 'data/image-manifest.json');
const IMAGES_DIR = path.join(ROOT, 'public/img');

const log = (message: string) => console.log(`[aperçu] ${message}`);

async function main() {
  const { tables, imageFiles, notes } = staticTables(profile);
  const published = selectPublished(tables);
  const { errors, warnings } = validatePublicContent(published);
  for (const problem of [...errors, ...warnings, ...notes]) {
    console.warn(`[aperçu] À RÉSOUDRE AVANT LA BASCULE  ${problem}`);
  }

  const preview = withStaticFallbacks(buildProfile({ tables: published, imageSrc: (id) => `/images/${id}` }), profile);
  const checked = checkProfile(preview);
  if (checked.problems.length) {
    for (const problem of checked.problems) console.error(`[aperçu] BLOQUANT  ${problem}`);
    process.exit(1);
  }

  // Les variantes du pipeline statique prennent le nom qu'elles auraient depuis la médiathèque.
  const manifest: Record<string, { base: string; width: number; height: number; widths: number[] }> = {};
  for (const image of imageFiles) {
    for (const width of image.widths) {
      await rename(path.join(ROOT, 'public', `${image.base}-${width}.webp`), path.join(IMAGES_DIR, `${image.id}-${width}.webp`));
    }
    manifest[`/images/${image.id}`] = { base: `/img/${image.id}`, width: image.width, height: image.height, widths: image.widths };
  }

  await writeSnapshot(preview, 'preview');
  await writeFile(MANIFEST_FILE, JSON.stringify(manifest, null, 2) + '\n');
  log(`${Object.keys(manifest).length} images, instantané écrit dans data/content.snapshot.ts.`);
  log('Aucune donnée n’a été lue ni écrite dans Supabase.');
}

main().catch((error: unknown) => {
  console.error(`[aperçu] BLOQUANT  ${(error as Error).message}`);
  process.exit(1);
});
