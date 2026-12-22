// Récupère au build le contenu publié et ses médias depuis Supabase, puis les écrit là où
// le site les attend : un instantané du profil, les variantes d'images et leur manifeste.
//
// Lancé par `scripts/build-content.mjs` quand `CONTENT_SOURCE=supabase`. Le site reste un
// export statique : rien ne lit Supabase au moment de la visite. Toute donnée incomplète ou
// illisible fait échouer le build, pour ne pas remplacer le dernier déploiement qui marche.
//
// Seuls partent dans `out/` les lignes publiées et les images qu'elles référencent.
// Les messages et l'état de publication ne sont même pas lus.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { buildProfile } from '@/lib/content/build-profile';
import { referencedImageIds, selectPublished } from '@/lib/content/public-subset';
import { checkProfile } from '@/lib/content/shape';
import { parseTables, type ContentTables } from '@/lib/content/tables';
import { validatePublicContent } from '@/lib/content/validate';
import { MEDIA_BUCKET, currentVariantFiles } from '@/lib/content/storage';
import type { ImagesRow } from '@/types/supabase.generated';
import { SKIPPED_TABLES, readContent, writeSnapshotMeta } from './lib/content-snapshot';
import { normalizePublicationId } from './lib/publication.mjs';
import {
  ROOT,
  accountFromEnv,
  describeAccount,
  loadScriptEnv,
  openSession,
  type ScriptClient,
} from './lib/supabase-script';
import { writeSnapshot } from './lib/snapshot';

const MANIFEST_FILE = path.join(ROOT, 'data/image-manifest.json');
const IMAGES_DIR = path.join(ROOT, 'public/img');
const OG_FILE = path.join(ROOT, 'public/og.jpg');
const BUCKET = MEDIA_BUCKET;

const log = (message: string) => console.log(`[contenu] ${message}`);

function fail(problems: string[]): never {
  for (const problem of problems) console.error(`[contenu] BLOQUANT  ${problem}`);
  console.error('[contenu] Build interrompu : le contenu du site public est incomplet ou invalide.');
  process.exit(1);
}

function isWebp(buffer: Buffer): boolean {
  return buffer.length > 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
}

// Réencode en WebP une variante reçue dans un autre format (repli JPEG de certains navigateurs),
// pour que le site ne serve qu'un format.
async function normalizeVariant(buffer: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  if (isWebp(buffer)) {
    const meta = await sharp(buffer).metadata();
    return { data: buffer, width: meta.width ?? 0, height: meta.height ?? 0 };
  }
  const { data, info } = await sharp(buffer, { failOn: 'error' })
    .rotate()
    .webp({ quality: 80, effort: 5 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

interface ManifestEntry {
  base: string;
  width: number;
  height: number;
  widths: number[];
}

async function writeImage(
  client: ScriptClient,
  row: ImagesRow,
  manifest: Record<string, ManifestEntry>,
  problems: string[],
  warnings: string[],
): Promise<Buffer | null> {
  const label = row.file_name ?? row.id;
  if (!row.storage_folder) return null; // Déjà signalé par la validation.
  const variants = [...new Set(row.variants ?? [])].filter((width) => Number.isInteger(width) && width > 0).sort((a, b) => a - b);

  // Le fichier en service de chaque largeur se lit dans le dossier : un remplacement laisse
  // l'ancien fichier en place, sous un nom versionné pour le nouveau.
  const format = row.format ?? 'webp';
  const listed = await client.storage.from(BUCKET).list(row.storage_folder, { limit: 100, sortBy: { column: 'name', order: 'asc' } });
  if (listed.error) {
    problems.push(`Image « ${label} » : lecture du dossier refusée (${listed.error.message}).`);
    return null;
  }
  const files = currentVariantFiles((listed.data ?? []).map((object) => object.name), format);

  const widths: number[] = [];
  let largest: { data: Buffer; width: number; height: number } | null = null;

  for (const width of variants) {
    try {
      const name = files.get(width);
      if (!name) {
        problems.push(`Image « ${label} » : variante de ${width} px déclarée sans fichier dans ${row.storage_folder}.`);
        continue;
      }
      const downloaded = await client.storage.from(BUCKET).download(`${row.storage_folder}/${name}`);
      if (downloaded.error) {
        problems.push(`Image « ${label} » : variante de ${width} px introuvable (${downloaded.error.message}).`);
        continue;
      }
      const raw = Buffer.from(await downloaded.data.arrayBuffer());
      if (raw.length === 0) {
        problems.push(`Image « ${label} » : variante de ${width} px vide.`);
        continue;
      }
      const variant = await normalizeVariant(raw);
      if (variant.width === 0 || variant.height === 0) {
        problems.push(`Image « ${label} » : variante de ${width} px illisible.`);
        continue;
      }
      if (variant.width > width + 1) warnings.push(`Image « ${label} » : la variante « ${width} » fait ${variant.width} px de large.`);
      await writeFile(path.join(IMAGES_DIR, `${row.id}-${width}.webp`), variant.data);
      widths.push(width);
      if (!largest || variant.width > largest.width) largest = variant;
    } catch (error) {
      problems.push(`Image « ${label} » : variante de ${width} px non traitable (${(error as Error).message}).`);
    }
  }

  if (largest) {
    // La plus grande variante doit être aux dimensions déclarées : un écart trahit un envoi tronqué.
    if (row.width && row.height && (Math.abs(largest.width - row.width) > 1 || Math.abs(largest.height - row.height) > 1)) {
      problems.push(`Image « ${label} » : reçue en ${largest.width} × ${largest.height}, annoncée en ${row.width} × ${row.height}.`);
    }
    manifest[`/images/${row.id}`] = { base: `/img/${row.id}`, width: largest.width, height: largest.height, widths };
    return largest.data;
  }
  return null;
}

async function main() {
  const env = await loadScriptEnv();
  const account = accountFromEnv(env.env, 'SUPABASE_PUBLISHER');
  // Le compte « publisher » sert à cela : lire le contenu et la médiathèque, rien d'autre.
  // Dans GitHub Actions, lui seul est accepté ; en local, le compte « admin » peut le remplacer
  // tant que le compte « publisher » n'existe pas.
  const strict = process.env.GITHUB_ACTIONS === 'true';
  const roles = strict ? ['publisher'] : ['publisher', 'admin'];
  const client = await openSession(env, account, 'SUPABASE_PUBLISHER', roles);
  const role = (await client.auth.getUser()).data.user?.app_metadata?.role;
  log(`Projet ${env.url.host}, lecture avec le compte « publisher » (${describeAccount(account)}).`);
  if (role === 'admin') console.warn('[contenu] ATTENTION  Lecture faite avec le compte « admin » : réservé aux essais en local, jamais dans le workflow.');

  // Identifiant de la publication demandée : il va dans la fiche du build, pour que la mise en
  // ligne confirme que c'est bien cette version qui est servie.
  const publicationId = process.env.PUBLICATION_ID ? normalizePublicationId(process.env.PUBLICATION_ID) : null;
  if (process.env.PUBLICATION_ID && !publicationId) fail(['PUBLICATION_ID n’est pas un identifiant de publication valide (UUID attendu).']);

  // 1. Lire toutes les tables, avec contrôle de complétude. L'empreinte de cet état est
  //    l'instantané du build : scripts/verify-snapshot.ts la recompare après la compilation.
  const raw = await readContent(client);
  log(`${Object.values(raw).reduce((sum, rows) => sum + rows.length, 0)} lignes lues dans ${Object.keys(raw).length - SKIPPED_TABLES.length} tables.`);

  // 2. Valider chaque ligne contre le contrat du schéma.
  const { tables, problems: parseProblems, unknownColumns } = parseTables(raw);
  for (const column of unknownColumns) console.warn(`[contenu] ATTENTION  Colonne reçue hors contrat : ${column}.`);
  if (parseProblems.length) fail(parseProblems);

  // 3. Ne garder que le contenu publié, puis contrôler qu'il est publiable.
  const published: ContentTables = selectPublished(tables);
  const { errors, warnings } = validatePublicContent(published);
  for (const warning of warnings) console.warn(`[contenu] ATTENTION  ${warning}`);
  if (errors.length) fail(errors);

  // 4. Construire le profil lu par les composants et le vérifier une dernière fois.
  const profile = buildProfile({ tables: published, imageSrc: (imageId) => `/images/${imageId}` });
  const checked = checkProfile(profile);
  if (checked.problems.length) fail(checked.problems);

  // 5. Télécharger les images référencées par le contenu publié, et seulement celles-là.
  await rm(IMAGES_DIR, { recursive: true, force: true });
  await mkdir(IMAGES_DIR, { recursive: true });
  const manifest: Record<string, ManifestEntry> = {};
  const imageProblems: string[] = [];
  const largestVariants = new Map<string, Buffer>();
  const images = new Map(published.images.map((row) => [row.id, row]));
  for (const imageId of referencedImageIds(published)) {
    const row = images.get(imageId);
    if (!row) continue; // Déjà signalé par la validation.
    const largest = await writeImage(client, row, manifest, imageProblems, warnings);
    if (largest) largestVariants.set(imageId, largest);
  }
  if (imageProblems.length) fail(imageProblems);
  log(`${Object.keys(manifest).length} images, ${Object.values(manifest).reduce((sum, entry) => sum + entry.widths.length, 0)} variantes écrites.`);

  // 6. Image de partage, aux mêmes dimensions que le pipeline statique.
  const settings = published.site_settings[0];
  const ogSource = settings?.og_image_id ? largestVariants.get(settings.og_image_id) : undefined;
  if (!ogSource) fail(['Image de partage introuvable parmi les images téléchargées.']);
  await sharp(ogSource)
    .rotate()
    .resize(1200, 630, { fit: 'cover', position: sharp.gravity.north })
    .jpeg({ quality: 85, mozjpeg: true })
    .toFile(OG_FILE);

  // 7. Écrire l'instantané et le manifeste, puis l'empreinte de l'état lu (la fiche d'identité
  //    du build suit, voir scripts/write-build-info.ts).
  await writeSnapshot(profile, 'supabase');
  await writeFile(MANIFEST_FILE, JSON.stringify(manifest, null, 2) + '\n');
  const meta = await writeSnapshotMeta(raw, publicationId);
  log(`Instantané ${meta.snapshotHash.slice(0, 12)}… (${meta.rows} lignes${publicationId ? `, publication ${publicationId}` : ''}).`);

  log(`Contenu prêt : ${profile.cinema.filmography.length} films, ${profile.theatre.productions.length} productions, ${profile.photos.length} photos, ${profile.keyInfoBlocks.length} blocs d'informations.`);
}

main().catch((error: unknown) => {
  fail([(error as Error).message]);
});
