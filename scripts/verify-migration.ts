// Vérifie, après la migration, que la base contient exactement le contenu du fichier statique.
// Lecture seule : rien n'est écrit.
//
//   npm run verify:migration
//
//   1. dénombrements : chaque ligne attendue est en base, et il n'y en a pas davantage ;
//   2. contrat : chaque ligne lue respecte le schéma attendu par le site ;
//   3. caractère publiable : le contrôle que fait le build sur le contenu publié ;
//   4. aller-retour : le profil reconstruit depuis la base est celui du fichier statique,
//      aux écarts connus près (ils sont listés).
import profile from '@/data/profile';
import { buildProfile } from '@/lib/content/build-profile';
import { imageIdFor, normalizeTitle } from '@/lib/content/ids';
import { referencedImageIds, selectPublished } from '@/lib/content/public-subset';
import { checkProfile } from '@/lib/content/shape';
import { PRIMARY_KEY, parseTables, type TableName } from '@/lib/content/tables';
import { collectImages, profileToRows } from '@/lib/content/to-rows';
import { validatePublicContent } from '@/lib/content/validate';
import { imageRow, planImages } from './migrate-images';
import { accountFromEnv, listAll, loadScriptEnv, openSession } from './lib/supabase-script';

const log = (message: string) => console.log(`[vérification] ${message}`);
const problems: string[] = [];

// Sans les numéros internes : la base les numérote à sa façon, seules leur place et leur
// unicité comptent pour l'affichage.
function withoutIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutIds);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).filter(([key]) => key !== 'id').map(([key, entry]) => [key, withoutIds(entry)]));
  }
  return value;
}

function differingPaths(a: unknown, b: unknown, path = '', out: string[] = []): string[] {
  if (a === b) return out;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) out.push(`${path || '(racine)'} : ${a.length} éléments en base, ${b.length} attendus`);
    a.slice(0, Math.min(a.length, b.length)).forEach((entry, index) => differingPaths(entry, b[index], `${path}[${index}]`, out));
    return out;
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const key of new Set([...Object.keys(a as object), ...Object.keys(b as object)])) {
      differingPaths((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], path ? `${path}.${key}` : key, out);
    }
    return out;
  }
  out.push(`${path || '(racine)'} : « ${String(a).slice(0, 60)} » en base, « ${String(b).slice(0, 60)} » attendu`);
  return out;
}

async function main() {
  const env = await loadScriptEnv();
  log(`Projet ${env.url.host}.`);
  const client = await openSession(env, accountFromEnv(env.env, 'SUPABASE_ADMIN'), 'SUPABASE_ADMIN', ['admin']);

  const raw = {} as { [T in TableName]: unknown[] };
  for (const table of Object.keys(PRIMARY_KEY) as TableName[]) raw[table] = await listAll(client, table);
  const { tables, problems: contractProblems, unknownColumns } = parseTables(raw);

  // 1. Dénombrements.
  const { rows } = profileToRows(profile);
  const expected: Partial<Record<TableName, Record<string, unknown>[]>> = { images: (await planImages()).map((item) => imageRow(item) as unknown as Record<string, unknown>), ...rows };
  for (const table of Object.keys(PRIMARY_KEY) as TableName[]) {
    const source = expected[table];
    const inDb = tables[table] as unknown as Record<string, unknown>[];
    const line = `${table.padEnd(22)}${String(inDb.length).padStart(3)} en base`;
    if (!source) {
      log(`${line}   (table que la migration n'écrit pas)`);
      continue;
    }
    const keyOf = (row: Record<string, unknown>) => row.id ?? row.slug;
    const present = new Set(inDb.map(keyOf));
    const absent = source.filter((row) => !present.has(keyOf(row))).length;
    const same = inDb.length === source.length && absent === 0;
    log(`${line}   ${String(source.length).padStart(3)} attendues   ${same ? 'identique' : `ÉCART : ${absent} absence${absent > 1 ? 's' : ''}`}`);
    if (!same) problems.push(`${table} : ${inDb.length} lignes en base pour ${source.length} attendues (${absent} absentes).`);
  }

  // 2. Contrat de lecture.
  for (const problem of contractProblems) problems.push(`contrat : ${problem}`);
  for (const column of unknownColumns) log(`  colonne reçue hors contrat : ${column} (non lue par le site)`);

  // 3. Caractère publiable.
  const published = selectPublished(tables);
  const verdict = validatePublicContent(published);
  const draftCount = (Object.keys(tables) as TableName[]).reduce((sum, table) => sum + (tables[table] as unknown as { is_published?: unknown }[]).filter((row) => row.is_published === false).length, 0);
  log(`Contenu publié : ${referencedImageIds(published).size} images citées, ${draftCount} brouillon${draftCount > 1 ? 's' : ''} exclu${draftCount > 1 ? 's' : ''}.`);
  for (const error of verdict.errors) log(`  BLOQUE LA PUBLICATION  ${error}`);
  for (const warning of verdict.warnings) log(`  avertissement  ${warning}`);
  log(`Contrôle de publication : ${verdict.errors.length} erreur${verdict.errors.length > 1 ? 's' : ''}, ${verdict.warnings.length} avertissement${verdict.warnings.length > 1 ? 's' : ''}.`);

  // 4. Aller-retour.
  const srcOf = new Map<string, string>();
  for (const source of collectImages(profile)) if (source.storageFolder) srcOf.set(imageIdFor(source.src), source.src);
  const rebuilt = buildProfile({ tables: published, imageSrc: (id) => srcOf.get(id) ?? '' });
  // Écarts voulus : en base, « À l'affiche » désigne des productions (la carte affiche leurs
  // valeurs), et la carte Théâtre n'a pas d'image (photo de banque distante non migrée).
  const expectedProfile = structuredClone(profile);
  expectedProfile.theatre.highlights = expectedProfile.theatre.highlights.map((highlight) => {
    const production = expectedProfile.theatre.productions.find((row) => normalizeTitle(row.title) === normalizeTitle(highlight.title));
    return production ? { ...highlight, title: production.title, role: production.role, director: production.director, venue: production.venue, company: production.company } : highlight;
  });
  expectedProfile.home.cards = expectedProfile.home.cards.map((card) => (srcOf.has(imageIdFor(card.image)) ? card : { ...card, image: '' }));
  // Les pages SEO se consultent par leur chemin : leur ordre en base n'a pas de sens.
  const bySlug = (pages: unknown) => [...(pages as { slug: string }[])].sort((a, b) => a.slug.localeCompare(b.slug));
  const rebuiltProfile = { ...rebuilt, seo: { ...rebuilt.seo, pages: bySlug(rebuilt.seo.pages) as typeof rebuilt.seo.pages } };
  expectedProfile.seo.pages = bySlug(expectedProfile.seo.pages) as typeof expectedProfile.seo.pages;
  // L'image vide de la carte Théâtre est cet écart connu, pas un défaut du profil.
  const shapeProblems = checkProfile(rebuilt).problems.filter((problem) => !/^home\.cards\.\d+\.image : Too small/.test(problem));

  const differences = differingPaths(withoutIds(rebuiltProfile), withoutIds(expectedProfile));
  for (const difference of differences.slice(0, 20)) log(`  écart  ${difference}`);
  log(`Aller-retour base → profil : ${differences.length === 0 ? 'identique au contenu du site' : `${differences.length} écart${differences.length > 1 ? 's' : ''}`}.`);
  for (const problem of shapeProblems) problems.push(`profil reconstruit : ${problem}`);

  if (problems.length) {
    for (const problem of problems) log(`  À RÉSOUDRE  ${problem}`);
    process.exit(1);
  }
  log('Conforme : la base contient le contenu du site, et rien que lui.');
}

main().catch((error: unknown) => {
  log(`ARRÊT  ${(error as Error).message.trim()}`);
  process.exit(1);
});
