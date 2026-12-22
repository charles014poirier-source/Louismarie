// Tests du mapping entre le contenu et la base : npm test
import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import profile from '@/data/profile';
import { buildProfile } from '@/lib/content/build-profile';
import { slugify, startYear } from '@/lib/content/ids';
import { referencedImageIds, selectPublished } from '@/lib/content/public-subset';
import { checkProfile } from '@/lib/content/shape';
import { imageIdFor, staticTables, withStaticFallbacks } from '@/lib/content/static-tables';
import { parseTables, type ContentTables, type TableName } from '@/lib/content/tables';
import { collectImages, localFile, profileToRows, storageFolderFor } from '@/lib/content/to-rows';
import { validatePublicContent } from '@/lib/content/validate';

const ROOT = process.cwd();

// Retire les identifiants de position : seuls leur unicité et leur stabilité comptent pour les composants.
function withoutIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutIds);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== 'id')
        .map(([key, entry]) => [key, withoutIds(entry)]),
    );
  }
  return value;
}

function rebuiltFrom(tables: ContentTables) {
  const srcOf = new Map<string, string>();
  for (const source of collectImages(profile)) {
    if (source.storageFolder) srcOf.set(imageIdFor(source.src), source.src);
  }
  return withStaticFallbacks(
    buildProfile({ tables: selectPublished(tables), imageSrc: (id) => srcOf.get(id) ?? `/images/${id}` }),
    profile,
  );
}

const { tables, notes } = staticTables(profile);

// Seule la carte Théâtre ne peut pas venir de la médiathèque : sa photo de banque est distante.
const BASELINE_ERRORS = ['Carte « Théâtre » : image manquante.'];
// Deux portraits de l'accueil n'existent qu'en 578 px de large : original HD à demander au client.
const BASELINE_WARNINGS = [
  'Portraits d\'accueil : image de moins de 960 px de large sur la ligne 3.',
  'Portraits d\'accueil : image de moins de 960 px de large sur la ligne 4.',
];
// Anomalies ajoutées par une modification, hors celles que le contenu actuel porte déjà.
function newProblems(problems: string[], baseline: string[]): string[] {
  return problems.filter((problem) => !baseline.includes(problem));
}

test('le contenu statique respecte la forme attendue par les composants', () => {
  assert.deepEqual(checkProfile(profile).problems, []);
});

test('aller-retour : profil statique → lignes de la base → profil identique', () => {
  assert.equal(notes.length, 2);
  assert.ok(notes.every((note) => note.includes('images.unsplash.com')), notes.join('\n'));

  // Dans la base, « En avant » désigne des productions : la carte affiche donc les valeurs de la
  // production. Le fichier statique porte deux jeux de valeurs pour les mêmes spectacles.
  const expected = structuredClone(profile);
  expected.theatre.highlights = expected.theatre.highlights.map((highlight) => {
    const production = expected.theatre.productions.find((row) => row.title.toLowerCase() === highlight.title.toLowerCase());
    assert.ok(production, `aucune production pour « ${highlight.title} »`);
    return {
      ...highlight,
      title: production.title,
      role: production.role,
      director: production.director,
      venue: production.venue,
      company: production.company,
    };
  });

  assert.deepEqual(withoutIds(rebuiltFrom(tables)), withoutIds(expected));
});

test('chaque image a un dossier imposé par la base : images/<identifiant de sa ligne>', () => {
  for (const source of collectImages(profile)) {
    if (!source.storageFolder) continue;
    const id = imageIdFor(source.src);
    // Reproductible : une migration rejouée retrouve la même ligne, donc ne crée pas de doublon.
    assert.equal(imageIdFor(source.src), id);
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(source.storageFolder, `images/${id}`);
  }
  assert.equal(storageFolderFor('https://images.unsplash.com/photo-1503095396549-807759245b35?w=800&q=80'), null);
});

test('un bloc « phrase et badges » devient deux lignes voisines, et le site n’y voit qu’un bloc', () => {
  const { rows } = profileToRows(profile, {
    imageId: () => null,
    categoryId: () => '',
    socialId: () => '',
  });
  // La base n'accepte qu'un élément par ligne de type « texte ».
  for (const row of rows.profile_key_info) {
    if (row.display === 'text') assert.equal(row.items?.length, 1, `${row.label} : une ligne « texte » porte une seule phrase`);
  }
  const mixed = profile.keyInfoBlocks.find((block) => block.text !== null && block.badges.length > 0);
  assert.ok(mixed, 'le contenu comporte un bloc mixte');
  const pair = rows.profile_key_info.filter((row) => row.label === mixed.label);
  assert.deepEqual(
    pair.map((row) => row.display),
    ['text', 'badges'],
  );
  assert.equal(pair[1].sort_order, (pair[0].sort_order ?? 0) + 1, 'les deux lignes sont côte à côte');

  // L'intitulé seul suffit à l'affichage, quel que soit l'ordre des deux lignes.
  const swapped = structuredClone(tables);
  swapped.profile_key_info = swapped.profile_key_info.map((row) => (row.label === mixed.label ? { ...row, sort_order: row.display === 'text' ? 99 : 98 } : row));
  const rebuilt = buildProfile({ tables: swapped, imageSrc: () => '' });
  assert.deepEqual(
    rebuilt.keyInfoBlocks.find((block) => block.label === mixed.label),
    mixed,
  );
  assert.equal(rebuilt.keyInfoBlocks.length, profile.keyInfoBlocks.length);
});

test('les lignes générées passent le contrat du schéma', () => {
  const parsed = parseTables(tables as unknown as { [T in TableName]: unknown[] });
  assert.deepEqual(parsed.problems, []);
  assert.deepEqual(parsed.unknownColumns, []);
});

test('la migration choisit des identifiants reproductibles et n’écrit jamais les colonnes générées', () => {
  // La base ne génère pas les identifiants : chaque ligne part avec le sien, identique d'une
  // exécution à l'autre, pour qu'une relance retrouve la ligne au lieu de la doubler.
  const first = profileToRows(profile);
  const second = profileToRows(profile);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  for (const table of ['films', 'productions', 'photos', 'categories', 'social_links', 'profile_key_info', 'hero_images', 'home_cards', 'videos', 'releases'] as const) {
    const ids = first.rows[table].map((row) => row.id);
    assert.ok(ids.length > 0 && ids.every((id) => typeof id === 'string' && uuid.test(id)), `${table} : identifiants absents ou mal formés`);
    assert.equal(new Set(ids).size, ids.length, `${table} : identifiants en double`);
    assert.deepEqual(second.rows[table].map((row) => row.id), ids, `${table} : identifiants non reproductibles`);
  }
  for (const table of ['films', 'productions', 'photos'] as const) {
    for (const row of first.rows[table]) {
      assert.equal('category_kind' in row, false, `${table} ne doit pas porter category_kind`);
    }
  }
  // Les références pointent vers les lignes : une catégorie citée a sa ligne, avec le même identifiant.
  const categoryIds = new Set(first.rows.categories.map((row) => row.id));
  for (const film of first.rows.films) assert.ok(film.category_id !== null && categoryIds.has(film.category_id), `film sans catégorie : ${film.title}`);
  // Le contenu déjà en ligne part publié ; seuls les contenus créés ensuite naissent en brouillon.
  for (const table of ['films', 'productions', 'photos', 'videos', 'hero_images', 'home_cards'] as const) {
    assert.ok(first.rows[table].length > 0 && first.rows[table].every((row) => row.is_published === true), table);
  }
});

test('le contenu publié est complet, aux anomalies connues près', () => {
  const { errors, warnings } = validatePublicContent(selectPublished(tables));
  assert.deepEqual(errors, BASELINE_ERRORS);
  assert.deepEqual(warnings, BASELINE_WARNINGS);
});

test('les brouillons et les états inconnus ne partent pas sur le site', () => {
  const draft = structuredClone(tables);
  draft.photos[0].is_published = false;
  draft.films[0].is_published = null;
  const kept = selectPublished(draft);
  assert.equal(kept.photos.length, tables.photos.length - 1);
  assert.equal(kept.films.length, tables.films.length - 1);
  assert.equal(kept.images.length, tables.images.length, 'la médiathèque, elle, n’a pas d’état de publication');
});

test('une image référencée mais absente de la médiathèque bloque la publication', () => {
  const broken = structuredClone(tables);
  const missing = broken.photos[0].image_id ?? '';
  broken.images = broken.images.filter((row) => row.id !== missing);
  const { errors } = validatePublicContent(broken);
  assert.ok(newProblems(errors, BASELINE_ERRORS).some((error) => error.includes('image inexistante')), errors.join('\n'));
});

test('deux bandes démo publiées bloquent la publication', () => {
  const twice = structuredClone(tables);
  const showreel = twice.videos.find((row) => row.kind === 'showreel');
  assert.ok(showreel);
  twice.videos.push({ ...showreel, id: '11111111-1111-4111-8111-111111111111' });
  const { errors } = validatePublicContent(twice);
  assert.deepEqual(newProblems(errors, BASELINE_ERRORS), ["Bande démo : 2 bande démo publiée(s) au lieu d'une."]);
});

test('une catégorie du mauvais type bloque la publication', () => {
  const misfiled = structuredClone(tables);
  const photoCategory = misfiled.categories.find((row) => row.kind === 'photo');
  assert.ok(photoCategory);
  misfiled.films[0].category_id = photoCategory.id;
  const { errors } = validatePublicContent(misfiled);
  assert.ok(newProblems(errors, BASELINE_ERRORS).some((error) => error.includes('au lieu de film')), errors.join('\n'));
});

test('une galerie vide bloque la publication, sauf autorisation explicite', () => {
  const empty = structuredClone(tables);
  empty.photos = [];
  const { errors } = validatePublicContent(empty);
  assert.ok(newProblems(errors, BASELINE_ERRORS).some((error) => error.includes('Photos de la galerie')), errors.join('\n'));
  assert.deepEqual(newProblems(validatePublicContent(empty, { mayBeEmpty: { photos: true } }).errors, BASELINE_ERRORS), []);
});

test('seules les images référencées par le contenu publié sont téléchargées', () => {
  const draft = structuredClone(tables);
  // Une photo de galerie dont l'image n'est citée nulle part ailleurs.
  const photo = draft.photos.find((row) => row.title === 'Portrait au clavier');
  assert.ok(photo?.image_id);
  photo.is_published = false;
  const referenced = referencedImageIds(selectPublished(draft));
  assert.equal(referenced.has(photo.image_id ?? ''), false);
  assert.equal(referenced.has(draft.site_settings[0].og_image_id ?? ''), true, 'l’image de partage est toujours nécessaire');
});

test('une ligne hors contrat est signalée, jamais ignorée', () => {
  const raw = structuredClone(tables) as unknown as { [T in TableName]: unknown[] };
  (raw.images[0] as Record<string, unknown>).width = 'large';
  (raw.films[0] as Record<string, unknown>).surprise = true;
  const parsed = parseTables(raw);
  assert.equal(parsed.problems.length, 1);
  assert.ok(parsed.problems[0].startsWith('images[0].width'), parsed.problems[0]);
  assert.deepEqual(parsed.unknownColumns, ['films.surprise']);
});

test('chaque image locale citée par le contenu existe dans assets/images', async () => {
  const sources = collectImages(profile);
  for (const source of sources) {
    if (source.file) await access(path.join(ROOT, 'assets/images', source.file));
  }
  assert.ok(sources.length >= 25);
});

test('l’image de partage du contenu est bien celle que le pipeline statique recadre', async () => {
  const script = await readFile(path.join(ROOT, 'scripts/optimize-images.mjs'), 'utf8');
  const source = script.match(/OG_SOURCE = '([^']+)'/)?.[1];
  assert.equal(source, localFile(profile.seo.ogImage));
});

test('utilitaires d’identifiants', () => {
  assert.equal(startYear('2022/23'), 2022);
  assert.equal(startYear('2003-2004'), 2003);
  assert.equal(startYear('en tournée'), null);
  assert.equal(slugify('Court-métrage'), 'court-metrage');
  assert.equal(slugify('Série TV'), 'serie-tv');
});

test('aucune variable secrète n’est lue hors des scripts serveur', async () => {
  const files = [
    ...(await sourceFiles(path.join(ROOT, 'app'))),
    ...(await sourceFiles(path.join(ROOT, 'components'))),
    ...(await sourceFiles(path.join(ROOT, 'lib'))),
    ...(await sourceFiles(path.join(ROOT, 'utils'))),
    path.join(ROOT, 'next.config.js'),
  ];
  // Les quatre variables NEXT_PUBLIC sont publiques par conception ; CONTENT_SOURCE n'est qu'un sélecteur de mode.
  const publicVariables = new Set([
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_CONTACT_ENDPOINT',
    'NEXT_PUBLIC_SITE_URL',
    'CONTENT_SOURCE',
  ]);
  for (const file of files) {
    const content = await readFile(file, 'utf8');
    for (const match of content.matchAll(/process\.env\.([A-Z0-9_]+)/g)) {
      assert.ok(publicVariables.has(match[1]), `${path.relative(ROOT, file)} lit ${match[1]}`);
    }
    assert.equal(/SERVICE_ROLE|_PASSWORD|_ACCESS_TOKEN/.test(content), false, `${path.relative(ROOT, file)} mentionne un secret`);
  }
});

test('le SDK Supabase n’est chargé que par l’espace d’administration', async () => {
  const files = [
    ...(await sourceFiles(path.join(ROOT, 'app/(site)'))),
    ...(await sourceFiles(path.join(ROOT, 'components'))),
    path.join(ROOT, 'app/layout.tsx'),
    path.join(ROOT, 'app/not-found.tsx'),
  ].filter((file) => !file.includes(`${path.sep}components${path.sep}admin${path.sep}`));
  for (const file of files) {
    const content = await readFile(file, 'utf8');
    assert.equal(content.includes('@supabase') || content.includes('utils/supabase'), false, `${path.relative(ROOT, file)} importe le SDK Supabase`);
  }
});

// Liste les fichiers de code d'un dossier, récursivement.
async function sourceFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await sourceFiles(full)));
    else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) files.push(full);
  }
  return files;
}
