// Migre le contenu statique (`data/profile.ts`) vers les tables Supabase.
//
// Utilisation :
//   npm run migrate:content                        simulation : compare le fichier à la base, n'écrit rien
//   npm run migrate:content -- --offline           simulation sans connexion (lignes que contient le fichier)
//   npm run migrate:content -- --apply             crée les lignes manquantes (compte « admin » requis)
//   npm run migrate:content -- --apply --update    crée les manquantes ET remet les lignes existantes
//                                                  aux valeurs du fichier statique
//
// Rejouable : chaque ligne est retrouvée par une clé naturelle (titre et année d'un film,
// chemin d'une page, plateforme d'un réseau…), ou par son identifiant si elle a été renommée
// depuis dans l'administration. Une ligne déjà présente n'est pas recréée ; sans --update
// elle n'est pas modifiée non plus, pour ne pas écraser ce que le client a déjà corrigé dans
// l'administration. L'état de publication d'une ligne existante n'est jamais touché.
//
// La base ne génère pas les identifiants : la migration les attribue elle-même, de façon
// déterministe, pour qu'une relance retombe sur les mêmes lignes.
//
// À lancer APRÈS `migrate:images` : les contenus référencent les lignes `images`.
//
// Le script passe par le SDK, donc par des requêtes à paramètres liés, avec la session du
// compte « admin » : les politiques RLS s'appliquent comme depuis l'administration.
import profile from '@/data/profile';
import { categoryIdFor, imageIdFor, normalizeTitle, socialIdFor } from '@/lib/content/ids';
import { collectImages, profileToRows, storageFolderFor, type RowReferences } from '@/lib/content/to-rows';
import { PRIMARY_KEY, type ContentTable, type Insert, type Row } from '@/lib/content/tables';
import { accountFromEnv, describeAccount, listAll, loadScriptEnv, openSession, type ScriptClient } from './lib/supabase-script';

const args = new Set(process.argv.slice(2));
const APPLY = args.has('--apply');
const UPDATE = args.has('--update');
const OFFLINE = args.has('--offline');

const log = (message: string) => console.log(`[migration] ${message}`);

// Ordre d'affichage et d'écriture : d'abord ce qui n'a aucune dépendance, puis ce qui
// référence une image, une catégorie ou un réseau social.
const ORDER: ContentTable[] = [
  'categories',
  'social_links',
  'site_settings',
  'site_profile',
  'music_settings',
  'profile_key_info',
  'pages',
  'hero_images',
  'home_cards',
  'home_social_features',
  'films',
  'productions',
  'releases',
  'videos',
  'home_social_block',
  'photos',
];

// Les deux seules tables sans dépendance : les autres les citent.
const ROOT_TABLES: ContentTable[] = ['categories', 'social_links'];

type AnyRow = Record<string, unknown>;

// Clé naturelle : ce qui identifie une ligne indépendamment de son identifiant en base.
const NATURAL_KEY: { [T in ContentTable]: (row: Partial<Insert<T>>) => string } = {
  site_settings: () => 'unique',
  site_profile: () => 'unique',
  music_settings: () => 'unique',
  home_social_block: () => 'unique',
  categories: (row) => `${row.kind}:${row.label ?? ''}`,
  social_links: (row) => String(row.platform ?? '').trim().toLowerCase(),
  // Un intitulé peut porter deux lignes (une phrase, des badges) : l'affichage les distingue.
  profile_key_info: (row) => `${row.label ?? ''}|${row.display ?? ''}`,
  pages: (row) => row.slug ?? '',
  hero_images: (row) => row.image_id ?? '',
  home_cards: (row) => row.link_url ?? '',
  home_social_features: (row) => row.title ?? '',
  films: (row) => `${normalizeTitle(row.title ?? '')}|${row.year ?? ''}`,
  productions: (row) => `${normalizeTitle(row.title ?? '')}|${row.year_label ?? ''}`,
  releases: (row) => normalizeTitle(row.title ?? ''),
  videos: (row) => `${row.kind}|${row.platform}|${row.video_id ?? ''}`,
  photos: (row) => `${row.image_id ?? ''}|${row.category_id ?? ''}`,
};

// Colonnes jamais imposées à une ligne existante.
const PRESERVED = new Set(['is_published']);

interface Existing {
  images: Row<'images'>[];
  tables: Record<ContentTable, AnyRow[]>;
}

async function loadExisting(client: ScriptClient): Promise<Existing> {
  const tables = {} as Record<ContentTable, AnyRow[]>;
  for (const table of ORDER) tables[table] = (await listAll(client, table)) as unknown as AnyRow[];
  return { images: await listAll(client, 'images'), tables };
}

function references(existing: Existing): RowReferences {
  const imageIds = new Map(existing.images.map((row) => [row.storage_folder, row.id]));
  const findId = (rows: AnyRow[], matches: (row: AnyRow) => boolean): string | null => {
    const row = rows.find(matches);
    return typeof row?.id === 'string' ? row.id : null;
  };
  // Une ligne déjà présente en base (créée à la main, avec son propre identifiant) est
  // réutilisée ; sinon la référence reçoit l'identifiant déterministe de la migration.
  return {
    imageId: (src) => {
      const folder = storageFolderFor(src);
      return folder ? (imageIds.get(folder) ?? imageIdFor(src)) : null;
    },
    categoryId: (kind, label) =>
      findId(existing.tables.categories, (row) => row.kind === kind && row.label === label) ?? categoryIdFor(kind, label),
    socialId: (platform) =>
      findId(existing.tables.social_links, (row) => String(row.platform ?? '').toLowerCase() === platform.toLowerCase()) ?? socialIdFor(platform),
  };
}

// Même valeur pour une ligne lue et une ligne à écrire, tableaux compris.
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

interface TablePlan {
  table: ContentTable;
  inserts: AnyRow[];
  updates: { target: string; label: string; changes: Record<string, unknown> }[];
  unchanged: number;
  duplicates: string[];
}

function planTable(table: ContentTable, wanted: AnyRow[], existingRows: AnyRow[]): TablePlan {
  const keyOf = NATURAL_KEY[table];
  const primaryKey = PRIMARY_KEY[table];
  const plan: TablePlan = { table, inserts: [], updates: [], unchanged: 0, duplicates: [] };
  const byKey = new Map(existingRows.map((row) => [keyOf(row), row]));
  const byId = new Map(existingRows.map((row) => [String(row[primaryKey] ?? ''), row]));
  const seen = new Set<string>();

  for (const row of wanted) {
    const key = keyOf(row);
    if (seen.has(key)) {
      plan.duplicates.push(key);
      continue;
    }
    seen.add(key);

    // Par sa clé naturelle, ou par son identifiant si elle a été renommée depuis : dans les
    // deux cas la ligne existe, elle n'est pas recréée.
    const found = byKey.get(key) ?? (typeof row.id === 'string' ? byId.get(row.id) : undefined);
    if (!found) {
      plan.inserts.push(row);
      continue;
    }

    const changes: Record<string, unknown> = {};
    for (const [column, value] of Object.entries(row)) {
      // L'état de publication d'une ligne existante ne se touche pas, ni la colonne générée,
      // ni l'identifiant : une ligne créée à la main garde le sien.
      if (PRESERVED.has(column) || column === 'category_kind' || column === 'id') continue;
      if (!sameValue(found[column], value)) changes[column] = value;
    }
    if (Object.keys(changes).length === 0) plan.unchanged += 1;
    else plan.updates.push({ target: String(found[primaryKey]), label: key, changes });
  }
  return plan;
}

function printPlan(plans: TablePlan[]): void {
  for (const plan of plans) {
    const label = plan.table.padEnd(22);
    if (plan.inserts.length === 0 && plan.updates.length === 0 && plan.duplicates.length === 0) {
      log(`  ${label}${String(plan.unchanged).padStart(3)} lignes, déjà en place`);
      continue;
    }
    log(
      `  ${label}${String(plan.inserts.length).padStart(3)} à créer   ${String(plan.updates.length).padStart(3)} différentes   ${String(plan.unchanged).padStart(3)} identiques`,
    );
    for (const key of plan.duplicates) log(`  ${' '.repeat(22)}DOUBLON dans le fichier statique : ${key}`);
  }
  const different = plans.some((plan) => plan.updates.length > 0);
  if (different && !UPDATE) log("  Les lignes différentes ne sont modifiées qu'avec --update.");
}

async function writeTable(client: ScriptClient, plan: TablePlan): Promise<void> {
  if (plan.inserts.length > 0) {
    const inserted = await client.from(plan.table).insert(plan.inserts as never);
    if (inserted.error) throw new Error(`${plan.table} : création refusée (${inserted.error.message}).`);
  }
  const primaryKey = PRIMARY_KEY[plan.table];
  // Les lignes existantes ne sont modifiées que sur demande explicite.
  for (const { target, label, changes } of UPDATE ? plan.updates : []) {
    const updated = await client.from(plan.table).update(changes as never).eq(primaryKey, target);
    if (updated.error) throw new Error(`${plan.table} « ${label} » : mise à jour refusée (${updated.error.message}).`);
  }
  if (plan.inserts.length || (UPDATE && plan.updates.length)) {
    log(`  ${plan.table.padEnd(22)}${plan.inserts.length} créées, ${UPDATE ? plan.updates.length : 0} mises à jour`);
  }
}

async function main() {
  // Sans connexion : les lignes que contient le fichier statique, avec les identifiants et
  // les références que la migration leur attribue. Seules les images distantes sont signalées.
  if (OFFLINE) {
    const { rows, warnings } = profileToRows(profile);
    log('Simulation hors connexion, aucune écriture : lignes que contient le fichier statique.');
    const count = (table: ContentTable) => `${rows[table].length} ligne${rows[table].length > 1 ? 's' : ''}`;
    for (const table of ORDER) log(`  ${table.padEnd(22)}${count(table).padStart(12)}`);
    for (const warning of warnings) log(`  À FOURNIR  ${warning}`);
    return;
  }

  const env = await loadScriptEnv();
  const account = accountFromEnv(env.env, 'SUPABASE_ADMIN');
  const client = await openSession(env, account, 'SUPABASE_ADMIN', ['admin']);

  const compute = async () => {
    const existing = await loadExisting(client);
    const { rows, warnings } = profileToRows(profile, references(existing));
    return { existing, warnings, plans: ORDER.map((table) => planTable(table, rows[table] as unknown as AnyRow[], existing.tables[table])) };
  };

  const first = await compute();
  // Les contenus citent des lignes `images` : elles doivent avoir été migrées avant.
  const missingImages = collectImages(profile).filter(
    (source) => source.storageFolder && !first.existing.images.some((row) => row.storage_folder === source.storageFolder),
  );

  log(`Comparaison du fichier statique et de la base, compte « admin » (${describeAccount(account)}).`);
  for (const warning of first.warnings) log(`  À FOURNIR  ${warning}`);
  printPlan(first.plans);
  if (missingImages.length > 0) {
    log(`  ${missingImages.length} images du fichier ne sont pas encore dans la médiathèque (lancer d'abord npm run migrate:images) :`);
    for (const source of missingImages) log(`    ${source.src}`);
  }

  if (!APPLY) {
    log("Simulation : rien n'a été écrit. Pour créer les lignes manquantes : npm run migrate:content -- --apply");
    return;
  }
  if (missingImages.length > 0) {
    log("ARRÊT  Rien n'a été écrit : les contenus référencent des images absentes de la médiathèque.");
    process.exit(1);
  }

  log('Écriture en cours…');
  // Passe 1 : les deux tables sans dépendance, pour que les lignes qui les citent
  // retrouvent ensuite leur identifiant.
  for (const table of ROOT_TABLES) await writeTable(client, first.plans.find((plan) => plan.table === table)!);

  // Passe 2 : tout le reste, références résolues.
  const second = await compute();
  for (const plan of second.plans) {
    if (!ROOT_TABLES.includes(plan.table)) await writeTable(client, plan);
  }

  log('État après écriture :');
  printPlan((await compute()).plans);
}

main().catch((error: unknown) => {
  log(`ARRÊT  ${(error as Error).message.trim()}`);
  process.exit(1);
});
