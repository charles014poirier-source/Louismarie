// Migre les images du site vers Supabase : variantes WebP dans le bucket privé `media`,
// puis une ligne par image dans la table `images`.
//
// Utilisation :
//   npm run migrate:images                 simulation : compare le plan aux fichiers du bucket et
//                                          aux lignes de la table ; n'écrit rien
//   npm run migrate:images -- --offline    le plan seul, sans se connecter
//   npm run migrate:images -- --apply      écrit dans le bucket et dans la table (compte « admin » requis)
//   options : --with-originals   envoie aussi le fichier original dans le dossier de l'image
//             --only=/images/…  traite une seule image
//
// Rejouable : une image déjà en place (même identifiant, fichiers identiques, ligne à jour)
// est passée. Le script ne supprime jamais rien et n'écrase jamais un fichier : lorsqu'une
// variante diffère de celle en place, le nouveau fichier prend un chemin versionné
// (`w<largeur>-v<version>.webp`), l'ancien reste à côté.
//
// La base impose deux règles, respectées ici :
//   - le dossier d'une image est `images/<identifiant de sa ligne>` : l'identifiant est donc
//     choisi par le script, de façon déterministe, et envoyé avec la ligne ;
//   - les variantes vont jusqu'à 8192 px, 16 au plus, jamais au-delà de la largeur déclarée,
//     et la plus grande largeur déclarée en fait partie. La largeur d'origine est donc
//     conservée, et rien n'est agrandi.
//
// La ligne n'est écrite qu'après l'envoi réussi de tous ses fichiers : `width`, `height` et
// `variants` ne décrivent jamais un fichier absent.
//
// À lancer AVANT `migrate:content` : les contenus référencent les lignes `images` créées ici.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import profile from '@/data/profile';
import { imageIdFor } from '@/lib/content/ids';
import {
  DEFAULT_FOCUS,
  MEDIA_BUCKET,
  currentVariantFiles,
  imageStorageFolder,
  nextVariantVersion,
  originalObjectPath,
  variantFileName,
  variantRuleProblem,
} from '@/lib/content/storage';
import { collectImages, type ImageSource } from '@/lib/content/to-rows';
import { prepareImage, renderVariant } from './lib/image-variants.mjs';
import {
  ROOT,
  accountFromEnv,
  describeAccount,
  loadScriptEnv,
  openSession,
  type ScriptClient,
} from './lib/supabase-script';

const log = (message: string) => console.log(`[images] ${message}`);

const FLAGS = new Set(process.argv.slice(2));
const APPLY = FLAGS.has('--apply');
const OFFLINE = FLAGS.has('--offline');
const WITH_ORIGINALS = FLAGS.has('--with-originals');
// `--only` doit être la clé d'une image du contenu : toute autre valeur est refusée, et n'est
// jamais recopiée dans un chemin ni dans une requête.
const KNOWN_SOURCES = new Set(collectImages(profile).map((source) => source.src));
const REQUESTED = [...FLAGS].find((arg) => arg.startsWith('--only='))?.slice('--only='.length);
const ONLY = REQUESTED !== undefined && KNOWN_SOURCES.has(REQUESTED) ? REQUESTED : undefined;

export interface PlannedImage {
  /** Identifiant de la ligne `images` : choisi ici, car son dossier en dépend. */
  id: string;
  source: ImageSource;
  folder: string;
  file: path.ParsedPath;
  /** Dimensions de la plus grande variante : ce que la base déclare. */
  width: number;
  height: number;
  /** Toutes les variantes, de la plus petite à la largeur d'origine. */
  widths: number[];
  /** La plus grande variante, déjà encodée : c'est elle qui fixe les dimensions. */
  largest: Buffer;
  original: Buffer;
  image: sharp.Sharp;
}

/** Toutes les images locales du contenu, prêtes à partir. `only` est une clé d'image du contenu. */
export async function planImages(only?: string): Promise<PlannedImage[]> {
  const planned: PlannedImage[] = [];
  for (const source of collectImages(profile)) {
    if (!source.storageFolder || !source.file) continue; // Photo de banque distante : à remplacer.
    if (only !== undefined && source.src !== only) continue;
    const id = imageIdFor(source.src);
    const file = path.parse(source.file);
    const original = await readFile(path.join(ROOT, 'assets/images', source.file));
    const { image, meta, widths } = await prepareImage(original, source.file);
    const declared = meta.width ?? 0;
    const problem = variantRuleProblem(widths, declared);
    if (problem) throw new Error(` ${source.file} (${declared} px de large) : ${problem}.`);
    const largest = await renderVariant(image, widths.at(-1)!);
    const dims = await sharp(largest).metadata();
    planned.push({
      id,
      source,
      folder: imageStorageFolder(id),
      file,
      width: dims.width ?? 0,
      height: dims.height ?? 0,
      widths,
      largest,
      original,
      image,
    });
  }
  return planned;
}

/** Ligne telle qu'elle est écrite dans `images`. */
export function imageRow(item: PlannedImage) {
  return {
    id: item.id,
    storage_folder: item.folder,
    file_name: item.source.file,
    width: item.width,
    height: item.height,
    variants: item.widths,
    format: 'webp',
    alt: item.source.alt,
    caption: item.source.caption,
    // Obligatoire en base : une image sans mise au point particulière est cadrée au centre.
    focus: item.source.focus ?? DEFAULT_FOCUS,
  };
}

type FileAction = 'présent' | 'à ajouter' | 'à remplacer';

interface PlannedFile {
  width: number;
  action: FileAction;
  /** Fichier en service pour cette largeur une fois le passage fait. */
  name: string;
}

interface ImageState {
  item: PlannedImage;
  files: PlannedFile[];
  /** Fichiers du dossier que le plan n'utilise pas : originaux, anciennes versions, largeurs retirées. */
  others: string[];
  /** Largeurs déclarées par la ligne en base sans fichier en service. */
  missing: number[];
  row: 'absente' | 'à jour' | 'à mettre à jour';
}

async function listNames(client: ScriptClient, folder: string): Promise<string[]> {
  const { data, error } = await client.storage.from(MEDIA_BUCKET).list(folder, { limit: 100, sortBy: { column: 'name', order: 'asc' } });
  if (error) throw new Error(` Lecture du dossier ${folder} refusée (${error.message}).`);
  return (data ?? []).map((object) => object.name);
}

async function readObject(client: ScriptClient, objectPath: string): Promise<Buffer> {
  const { data, error } = await client.storage.from(MEDIA_BUCKET).download(objectPath);
  if (error) throw new Error(` Lecture de ${objectPath} refusée (${error.message}).`);
  return Buffer.from(await data.arrayBuffer());
}

// Ce que le passage ferait pour une image, lu dans le bucket et dans la table. Rien n'est écrit.
async function inspect(client: ScriptClient, item: PlannedImage): Promise<ImageState> {
  const names = await listNames(client, item.folder);
  const inService = currentVariantFiles(names);
  const files: PlannedFile[] = [];
  const used = new Set<string>();
  for (const width of item.widths) {
    const current = inService.get(width);
    if (!current) {
      files.push({ width, action: 'à ajouter', name: variantFileName(width) });
      continue;
    }
    used.add(current);
    // Seul un contenu différent appelle un remplacement, jamais un simple changement de date.
    const remote = await readObject(client, `${item.folder}/${current}`);
    const local = width === item.width ? item.largest : await renderVariant(item.image, width);
    files.push(
      remote.equals(local)
        ? { width, action: 'présent', name: current }
        // Jamais un écrasement : le nouveau fichier reçoit le numéro de version suivant.
        : { width, action: 'à remplacer', name: variantFileName(width, nextVariantVersion(names, width)) },
    );
  }
  const others = names.filter((name) => !used.has(name));

  const found = await client.from('images').select('id,width,height,variants,format').eq('id', item.id).maybeSingle();
  if (found.error) throw new Error(` Lecture de la ligne « ${item.folder} » refusée (${found.error.message}).`);
  if (!found.data) return { item, files, others, missing: [], row: 'absente' };

  const { data: row } = found;
  const declared = [...(row.variants ?? [])].sort((a, b) => a - b);
  const wanted = imageRow(item);
  const stale =
    row.width !== wanted.width || row.height !== wanted.height || row.format !== wanted.format ||
    JSON.stringify(declared) !== JSON.stringify(wanted.variants);
  return { item, files, others, missing: declared.filter((width) => !inService.has(width)), row: stale ? 'à mettre à jour' : 'à jour' };
}

async function upload(client: ScriptClient, objectPath: string, data: Buffer, contentType: string): Promise<void> {
  const uploaded = await client.storage.from(MEDIA_BUCKET).upload(objectPath, data, { contentType });
  if (uploaded.error) throw new Error(` Envoi de ${objectPath} refusé (${uploaded.error.message}).`);
}

// Écrit une image : ses fichiers manquants ou remplacés d'abord, sa ligne ensuite.
async function apply(client: ScriptClient, state: ImageState): Promise<string> {
  const { item } = state;
  for (const file of state.files) {
    if (file.action === 'présent') continue;
    await upload(client, `${item.folder}/${file.name}`, file.width === item.width ? item.largest : await renderVariant(item.image, file.width), 'image/webp');
  }
  if (WITH_ORIGINALS) {
    const objectPath = originalObjectPath(item.folder, item.file.ext);
    if (!state.others.includes(path.posix.basename(objectPath))) {
      await upload(client, objectPath, item.original, `image/${item.file.ext === '.png' ? 'png' : 'jpeg'}`);
    }
  }

  const wanted = imageRow(item);
  if (state.row === 'absente') {
    const inserted = await client.from('images').insert(wanted).select('id').single();
    if (inserted.error) throw new Error(` Création de « ${item.folder} » refusée (${inserted.error.message}).`);
    return 'ligne créée';
  }
  if (state.row === 'à mettre à jour') {
    // Les textes saisis ensuite dans l'administration ne sont pas remplacés : seulement ce qui
    // décrit les fichiers.
    const updated = await client.from('images').update({ width: wanted.width, height: wanted.height, variants: wanted.variants, format: wanted.format }).eq('id', item.id);
    if (updated.error) throw new Error(` Mise à jour de « ${item.folder} » refusée (${updated.error.message}).`);
    return 'ligne mise à jour';
  }
  return 'ligne inchangée';
}

// Après écriture : chaque variante déclarée a bien un fichier en service, et la ligne décrit
// ces fichiers. La liste du dossier fait foi.
async function inconsistency(client: ScriptClient, item: PlannedImage): Promise<{ problem: string | null; warning: string | null }> {
  const names = await listNames(client, item.folder);
  const inService = [...currentVariantFiles(names).keys()].sort((a, b) => a - b);
  const absent = item.widths.filter((width) => !inService.includes(width));
  if (absent.length) return { problem: `variante(s) déclarée(s) sans fichier en service : ${absent.join(', ')}`, warning: null };
  // Un fichier d'une autre largeur, présent sans être déclaré, n'est pas une faute du passage :
  // il est signalé, jamais supprimé.
  const warning = inService.filter((width) => !item.widths.includes(width));
  const found = await client.from('images').select('width,height,variants').eq('id', item.id).maybeSingle();
  if (found.error) return { problem: found.error.message, warning: null };
  const wanted = imageRow(item);
  if (found.data && (found.data.width !== wanted.width || found.data.height !== wanted.height || JSON.stringify([...(found.data.variants ?? [])].sort((a, b) => a - b)) !== JSON.stringify(wanted.variants))) {
    return { problem: 'la ligne ne décrit pas les fichiers en service', warning: null };
  }
  return { problem: null, warning: warning.length ? `fichier(s) en service non déclaré(s) : ${warning.join(', ')}` : null };
}

const sizes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} Mo`;

function label(item: PlannedImage): string {
  return `« ${item.source.alt || item.source.caption || item.source.file} »`;
}

async function main() {
  if (REQUESTED !== undefined && ONLY === undefined) {
    log("ARRÊT  --only doit être la clé d'une image du contenu (par exemple /images/portraits/portrait-mer.jpg).");
    process.exit(2);
  }

  const planned = await planImages(ONLY);

  if (OFFLINE) {
    const variants = planned.reduce((sum, item) => sum + item.widths.length, 0);
    log(`Plan : ${planned.length} images, ${variants} variantes, jusqu'à la largeur d'origine de chacune (aucune connexion).`);
    for (const item of planned) {
      log(`  ${String(item.widths.length).padStart(2)} variantes  ${item.width}×${item.height}  ${item.folder}  ${label(item)}`);
    }
    for (const source of collectImages(profile).filter((source) => !source.storageFolder)) log(`  hors migration (image distante) : ${source.src}`);
    return;
  }

  const env = await loadScriptEnv();
  log(`${APPLY ? 'Écriture' : 'Simulation'} dans « ${MEDIA_BUCKET} », compte « admin » (${describeAccount(accountFromEnv(env.env, 'SUPABASE_ADMIN'))}).`);
  const client = await openSession(env, accountFromEnv(env.env, 'SUPABASE_ADMIN'), 'SUPABASE_ADMIN', ['admin']);

  const states: ImageState[] = [];
  for (const item of planned) states.push(await inspect(client, item));

  const count = (action: FileAction) => states.flatMap((state) => state.files).filter((file) => file.action === action);
  const identical = count('présent').length;
  const additions = count('à ajouter');
  const replacements = count('à remplacer');
  const rows = { absente: 0, 'à jour': 0, 'à mettre à jour': 0 } as Record<ImageState['row'], number>;
  for (const state of states) rows[state.row] += 1;
  // Ce que les ajouts pèseront : les fichiers sont encodés pour la mesure seulement en simulation.
  let addedBytes = 0;
  if (!APPLY) {
    for (const state of states) {
      for (const file of state.files.filter((entry) => entry.action === 'à ajouter')) {
        addedBytes += (file.width === state.item.width ? state.item.largest : await renderVariant(state.item.image, file.width)).length;
      }
    }
  }

  for (const state of states) {
    const changed = state.files.filter((file) => file.action !== 'présent');
    const detail = changed.map((file) => `${file.action} w${file.width}`).join(', ') || 'fichiers identiques';
    const line =
      state.row === 'absente' ? 'ligne à créer'
      : state.row === 'à jour' ? 'ligne à jour'
      : `ligne à mettre à jour : ${state.item.width}×${state.item.height}, variantes ${state.item.widths.join(',')}`;
    log(`  ${state.item.folder}  ${label(state.item)}`);
    log(`      ${detail}  ·  ${line}${state.missing.length ? `  ·  ÉCART : variante(s) déclarée(s) sans fichier ${state.missing.join(',')}` : ''}`);
    for (const name of state.others) log(`      hors ligne, conservé : ${name}`);
  }

  log(
    `Récapitulatif : ${states.length} images, ${identical} fichiers identiques, ${additions.length} à ajouter${APPLY ? '' : ` (${sizes(addedBytes)})`}, ${replacements.length} à remplacer par un chemin versionné ; lignes : ${rows.absente} à créer, ${rows['à mettre à jour']} à mettre à jour, ${rows['à jour']} à jour.`,
  );

  if (!APPLY) {
    log('Aucune écriture. Pour écrire : npm run migrate:images -- --apply');
    return;
  }

  const tally = new Map<string, number>();
  const problems: string[] = [];
  let written = 0;
  for (const [index, state] of states.entries()) {
    const outcome = await apply(client, state);
    written += state.files.filter((file) => file.action !== 'présent').length;
    tally.set(outcome, (tally.get(outcome) ?? 0) + 1);
    const checked = await inconsistency(client, planned[index]);
    if (checked.problem) problems.push(`${planned[index].folder} : ${checked.problem}`);
    if (checked.warning) log(`  À NOTER  ${planned[index].folder} : ${checked.warning}`);
  }
  // Issues de l'écriture, au singulier et au pluriel.
  const OUTCOMES: Record<string, [string, string]> = {
    'ligne créée': ['ligne créée', 'lignes créées'],
    'ligne mise à jour': ['ligne mise à jour', 'lignes mises à jour'],
    'ligne inchangée': ['ligne inchangée', 'lignes inchangées'],
  };
  log(`Terminé : ${written} fichier${written > 1 ? 's' : ''} envoyé${written > 1 ? 's' : ''} ; ${[...tally].map(([outcome, count]) => (OUTCOMES[outcome] ?? [outcome, outcome])[count > 1 ? 1 : 0].replace(/^(ligne?s?) /, `${count} $1 `)).join(', ') || 'rien à faire'}.`);
  if (problems.length) {
    for (const problem of problems) log(`  INCOHÉRENT  ${problem}`);
    process.exit(1);
  }
  log('Cohérence vérifiée : chaque ligne décrit exactement les fichiers en service de son dossier.');
}

// Le plan et la ligne sont importés par le contrôle préalable : le script ne s'exécute que
// lancé directement, c'est-à-dire quand le fichier lancé est ce fichier-ci.
const launchedFile = process.argv[1] ? path.resolve(process.argv[1]) : null;
if (launchedFile === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    log(`ARRÊT  ${(error as Error).message.trim()}`);
    process.exit(1);
  });
}
