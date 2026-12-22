// Contrôle préalable à la migration, sans aucune écriture.
//
//   npm run preflight
//
// Avant d'écrire quoi que ce soit, vérifie que ce que la migration compte écrire est accepté
// par la base réelle :
//   1. le compte utilisé porte bien le rôle « admin » ;
//   2. les 19 tables se lisent avec ce compte, et toutes les colonnes du contrat y existent ;
//   3. chaque ligne à écrire passe les contraintes de la base (colonnes obligatoires,
//      contraintes de contrôle, énumérations, longueurs, droits d'écriture) ;
//   4. les lignes d'une même table ne se heurtent pas entre elles (unicités de la base) ;
//   5. le bucket « media » répond avec ce compte ;
//   6. aucune ligne n'a été ajoutée par le contrôle (dénombrements avant et après).
//
// Comment la vérification 3 se fait sans écrire : chaque ligne est envoyée une seule fois,
// suivie de deux copies portant la même clé primaire. La base examine les trois — colonnes
// obligatoires, contraintes de contrôle, énumérations, longueurs, politiques RLS — puis
// refuse la seconde copie sur la clé primaire et annule toute la requête. Une réponse
// « doublon sur la clé primaire » signifie donc que la ligne est acceptée par tout le reste ;
// toute autre réponse est un écart à résoudre. La première ligne est exactement celle que la
// migration écrira : si la base devait refuser de fabriquer sa clé primaire, on le voit ici.
//
// Les clés étrangères, elles, sont contrôlées par la base en fin de requête et ne sont pas
// atteintes ici : elles sont validées à l'écriture réelle, table par table, en une seule
// requête par table (une table refusée n'est pas écrite du tout).
import profile from '@/data/profile';
import { tableSchemas, type TableName } from '@/lib/content/tables';
import { profileToRows } from '@/lib/content/to-rows';
import { MEDIA_BUCKET } from '@/lib/content/storage';
import { stableUuid } from '@/lib/content/ids';
import { imageRow, planImages } from './migrate-images';
import { accountFromEnv, listAll, loadScriptEnv, openSession, type ScriptClient } from './lib/supabase-script';

const log = (message: string) => console.log(`[préflight] ${message}`);
const problems: string[] = [];
const notes: string[] = [];

// Tables écrites par la migration, dans son ordre : les images d'abord, puis le contenu.
const WRITTEN: TableName[] = [
  'images',
  'categories', 'social_links', 'site_settings', 'site_profile', 'music_settings', 'profile_key_info', 'pages',
  'hero_images', 'home_cards', 'home_social_features', 'films', 'productions', 'releases', 'videos',
  'home_social_block', 'photos',
];
const ALL_TABLES = Object.keys(tableSchemas) as TableName[];

// Clé primaire des copies d'essai des lignes qui n'en portent pas : la même pour les deux.
const PROBE_UUID = '0bad0000-0000-4000-8000-000000000000';
// Clés primaires distinctes pour l'essai d'une table entière : la base vérifie alors les
// unicités entre les lignes, et seule la dernière, répétée, se heurte à la clé primaire.
const PROBE_BATCH = Array.from({ length: 100 }, (_, index) => stableUuid(`probe:${index}`));

// La ligne telle que la migration l'écrit, puis deux copies. Quand la ligne porte déjà sa
// clé primaire (identifiant choisi, réglage unique numéroté, chemin d'une page), les copies
// sont identiques à la ligne : c'est elle-même qui se heurte à la clé primaire.
function probePayload(table: TableName, row: Record<string, unknown>): Record<string, unknown>[] {
  const copy = row.id !== undefined || table === 'pages' ? { ...row } : { ...row, id: PROBE_UUID };
  return [row, copy, copy];
}

function rowLabel(row: Record<string, unknown>): string {
  const label = row.title ?? row.slug ?? row.label ?? row.link_url ?? row.platform ?? row.file_name;
  return label ? String(label).slice(0, 60) : '(sans intitulé)';
}

// Dénombre exactement chaque table, et vérifie au passage que toutes les colonnes du contrat
// existent (une colonne absente est nommée par la base).
async function countTables(client: ScriptClient): Promise<{ counts: Map<TableName, number | null>; missing: string[] }> {
  const counts = new Map<TableName, number | null>();
  const missing: string[] = [];
  for (const table of ALL_TABLES) {
    const columns = Object.keys(tableSchemas[table].shape as Record<string, unknown>);
    let remaining = [...columns];
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const { count, error } = await client.from(table).select(remaining.join(','), { count: 'exact', head: true });
      if (!error) {
        counts.set(table, count ?? 0);
        break;
      }
      const absent = error.message.match(/Could not find the ['"]?([\w.]+)['"]? (?:column|table)/i);
      if (error.code !== 'PGRST204' || !absent) {
        counts.set(table, null);
        missing.push(`${table} : lecture refusée (${error.code ?? ''} ${error.message.slice(0, 120)})`);
        break;
      }
      const name = absent[1].split('.').at(-1)!;
      missing.push(`${table}.${name} : colonne du contrat absente de la base.`);
      remaining = remaining.filter((column) => column !== name);
      if (remaining.length === 0) {
        counts.set(table, null);
        break;
      }
    }
  }
  return { counts, missing };
}

interface Trial {
  refusedBy: string | null;
  other: string | null;
}

const refused = (error: { code?: string; message: string; details?: string }): string | null =>
  error.code === '23505' ? error.message.match(/violates unique constraint ["']([^"']+)["']/)?.[1] ?? null : null;
const describe = (error: { code?: string; message: string; details?: string }): string =>
  `${error.code ?? 'sans code'} ${error.message.slice(0, 200)}${error.details ? ` — ${String(error.details).slice(0, 200)}` : ''}`;

// Ligne d'essai et ses deux copies : la base doit refuser le doublon sur la clé primaire, et
// rien d'autre. Un autre refus désigne ce que la ligne ne satisfait pas.
async function trial(client: ScriptClient, table: TableName, row: Record<string, unknown>): Promise<Trial> {
  const { error } = await client.from(table).insert(probePayload(table, row) as never);
  if (!error) return { refusedBy: null, other: 'ACCEPTÉE : des lignes ont été écrites, arrêt immédiat' };
  const constraint = refused(error);
  if (constraint) return { refusedBy: constraint, other: null };
  return { refusedBy: null, other: describe(error) };
}

// Toutes les lignes d'une table en une seule requête, puis la première une seconde fois :
// la fin est toujours refusée par la clé primaire. Au passage, la base vérifie que les lignes
// ne se heurtent pas entre elles sur une contrainte d'unicité (intitulé, chemin…).
async function trialBatch(client: ScriptClient, table: TableName, rows: Record<string, unknown>[]): Promise<Trial> {
  if (rows.length < 2) return { refusedBy: null, other: null };
  const batch = rows.map((row, index) => (table === 'pages' ? { ...row } : { ...row, id: typeof row.id === 'string' ? row.id : PROBE_BATCH[index] }));
  const { error } = await client.from(table).insert([...batch, batch[0]] as never);
  if (!error) return { refusedBy: null, other: 'ACCEPTÉE : des lignes ont été écrites, arrêt immédiat' };
  const constraint = refused(error);
  if (constraint && /pkey/i.test(constraint)) return { refusedBy: null, other: null };
  return { refusedBy: null, other: describe(error) };
}

async function countRows(client: ScriptClient, table: TableName): Promise<number | null> {
  const { count, error } = await client.from(table).select('*', { count: 'exact', head: true });
  return error ? null : count ?? 0;
}

async function main() {
  const env = await loadScriptEnv();
  log(`Projet ${env.url.host}.`);
  const client = await openSession(env, accountFromEnv(env.env, 'SUPABASE_ADMIN'), 'SUPABASE_ADMIN', ['admin']);
  log('Session du compte « admin » ouverte, rôle « admin » confirmé par la base.');

  // 1. Tables et colonnes, dénombrement avant tout essai.
  const before = await countTables(client);
  for (const line of before.missing) problems.push(line);
  log(`Tables lues : ${[...before.counts.values()].filter((count) => count !== null).length}/19.`);
  log(`Lignes présentes avant : ${[...before.counts].filter(([, count]) => count).map(([table, count]) => `${table} ${count}`).join(', ') || 'aucune'}.`);
  const messages = before.counts.get('messages') ?? 0;
  if (messages > 0) notes.push(`messages contient ${messages} ligne${messages > 1 ? 's' : ''} : jamais lu ni écrit par la migration.`);

  // 2. Essais, lignes identiques à celles de la migration.
  const plannedImages = await planImages();
  const { rows: content } = profileToRows(profile);
  const planned: Partial<Record<TableName, Record<string, unknown>[]>> = {
    images: plannedImages.map((item) => imageRow(item) as unknown as Record<string, unknown>),
    ...content,
  };
  let total = 0;
  let accepted = 0;
  const refusedBy = new Map<string, number>();
  for (const table of WRITTEN) {
    const rows = planned[table] ?? [];
    let ok = 0;
    for (const row of rows) {
      total += 1;
      const result = await trial(client, table, row);
      if (result.refusedBy) {
        ok += 1;
        accepted += 1;
        refusedBy.set(result.refusedBy, (refusedBy.get(result.refusedBy) ?? 0) + 1);
        continue;
      }
      problems.push(`${table} « ${rowLabel(row)} » : ${result.other}`);
      if (result.other?.startsWith('ACCEPTÉE')) {
        log(`  ARRÊT IMMÉDIAT  ${table} « ${rowLabel(row)} » : ${result.other}`);
        process.exit(1);
      }
    }
    log(`  ${table.padEnd(22)}${String(rows.length).padStart(3)} lignes essayées, ${String(ok).padStart(3)} acceptées par les contraintes`);

    // Les lignes d'une même table ne doivent pas se heurter entre elles (unicités de la base).
    const batch = await trialBatch(client, table, rows);
    if (batch.other) {
      if (batch.other.startsWith('ACCEPTÉE')) {
        log(`  ARRÊT IMMÉDIAT  ${table} : ${batch.other}`);
        process.exit(1);
      }
      problems.push(`${table} : les lignes se heurtent entre elles — ${batch.other}`);
    }

    // Garde-fou table par table : le nombre de lignes doit être exactement le même qu'avant.
    const now = await countRows(client, table);
    if (now === null || now !== (before.counts.get(table) ?? null)) {
      log(`  ARRÊT IMMÉDIAT  ${table} : le nombre de lignes a changé pendant les essais. Ne pas lancer la migration.`);
      process.exit(1);
    }
  }
  log(`${accepted}/${total} lignes essayées, refusées uniquement sur la clé primaire : ${[...refusedBy].map(([name, count]) => `${name} (${count})`).join(', ')}.`);

  // 3. Bucket. Avec un compte utilisateur, Supabase ne liste pas les buckets : l'existence
  // et le caractère privé du bucket ne se prouvent que par le premier envoi réel.
  const listed = await client.storage.from(MEDIA_BUCKET).list('', { limit: 100, sortBy: { column: 'name', order: 'asc' } });
  if (listed.error) problems.push(`Bucket « ${MEDIA_BUCKET} » : lecture refusée (${listed.error.message}).`);
  else {
    log(`Bucket « ${MEDIA_BUCKET} » : lecture du dossier racine acceptée, ${listed.data?.length ?? 0} entrée(s).`);
    notes.push("L'existence, le caractère privé et le droit d'envoi du bucket « media » ne se prouvent que par le premier envoi réel d'un fichier.");
  }

  // 4. Rien n'a dû être écrit.
  const after = await countTables(client);
  const changed = ALL_TABLES.filter((table) => before.counts.get(table) !== after.counts.get(table));
  if (changed.length) problems.push(`Dénombrements modifiés par le contrôle : ${changed.map((table) => `${table} ${before.counts.get(table)} → ${after.counts.get(table)}`).join(', ')}.`);
  else log('Dénombrements après : identiques. Rien n’a été écrit.');

  for (const note of notes) log(`  À NOTER  ${note}`);
  if (problems.length) {
    for (const problem of problems) log(`  À RÉSOUDRE  ${problem}`);
    log(`${problems.length} problème${problems.length > 1 ? 's' : ''} à résoudre avant la migration. Aucune écriture.`);
    process.exit(1);
  }
  log(`Compatible : les ${total} lignes à écrire sont acceptées par les contraintes des tables. Aucune écriture.`);
}

main().catch((error: unknown) => {
  log(`ARRÊT  ${(error as Error).message.trim()}`);
  process.exit(1);
});
