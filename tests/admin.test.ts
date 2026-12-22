// Tests de l'édition dans l'administration : npm test. Aucune écriture, aucune connexion.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TypedClient } from '@/lib/content/list';
import { formProblems, initialForm, toValues } from '@/lib/admin/form-values';
import { ALT_MAX, IMPORT_CEILING, IMPORT_MAX_BYTES, baseName, describeStorageError, formatFor, importProblem, importedRow, planWidths } from '@/lib/admin/import-image';
import { deletionBlock, describeError, insertValues } from '@/lib/admin/mutations';
import { forgetPending, pendingPublicationId, publishMessage, requestPublish } from '@/lib/admin/publish';
import { REQUESTED_EXPIRES_MS } from '@/lib/publication-contract.mjs';
import { TABLE_SPECS, specOf } from '@/lib/admin/schema';
import { PRIMARY_KEY, type TableName } from '@/lib/content/tables';

const SPEC = (table: TableName) => {
  const spec = specOf(table);
  assert.ok(spec, `${table} est décrite`);
  return spec!;
};

test('chaque table de contenu modifiable est décrite, avec un intitulé et des champs connus de la base', () => {
  for (const table of Object.keys(TABLE_SPECS) as TableName[]) {
    const spec = SPEC(table);
    assert.ok(spec.label.length > 0 && spec.singular.length > 0, table);
    // Le titre et les champs existent en base, et aucune colonne gérée par la base n'est éditable.
    const columns = PRIMARY_KEY[table];
    assert.ok(columns.length > 0);
    for (const field of spec.fields) {
      assert.ok(!['id', 'created_at', 'updated_at', 'category_kind'].includes(field.key), `${table}.${field.key}`);
      if (field.type === 'select') assert.ok((field.options?.length ?? 0) > 0, `${table}.${field.key} : un choix sans options`);
      if (field.type === 'category') assert.ok(field.kind, `${table}.${field.key} : type de catégorie absent`);
    }
    if (spec.singleton) {
      assert.equal(spec.deletable, false, `${table} : une fiche unique ne se supprime pas`);
    }
  }
  // Les messages et l'état de publication ne s'éditent pas.
  assert.equal(specOf('messages'), undefined);
  assert.equal(specOf('site_state'), undefined);
});

test('une nouvelle ligne reçoit un identifiant, se place en fin de liste et naît en brouillon', () => {
  const existing = [{ id: 'a', sort_order: 1 }, { id: 'b', sort_order: 4 }];
  const values = insertValues('films', { title: 'Nouveau film', category_kind: 'film', id: 'imposé' }, existing);
  assert.match(String(values.id), /^[0-9a-f-]{36}$/);
  assert.equal(values.sort_order, 5);
  assert.equal(values.is_published, false);
  // La base calcule la colonne et n'accepte pas un identifiant imposé par le formulaire.
  assert.equal(values.category_kind, undefined);
  assert.notEqual(values.id, 'imposé');

  // Les pages ont pour clé leur chemin : la base n'en fabrique pas, le formulaire le donne.
  assert.equal(insertValues('pages', { slug: '/infos', title: 'Infos' }, []).id, undefined);
  // Une fiche unique ne reçoit jamais d'identifiant : sa ligne existe déjà (id = 1).
  assert.equal(insertValues('site_profile', { name: 'Louis-Marie' }, []).id, undefined);
  // Sans ordre d'affichage, pas de numéro de tri.
  assert.equal(insertValues('pages', { slug: '/infos' }, []).sort_order, undefined);
});

test('un refus de la base devient un message compréhensible, jamais le texte technique', () => {
  assert.match(describeError({ code: '23505', message: 'duplicate key value violates unique constraint "films_pkey"' }), /existe déjà/);
  assert.match(describeError({ code: '23502', message: 'null value in column "title" of relation "films" violates not-null constraint' }), /obligatoire/);
  assert.match(describeError({ code: '23503', message: 'insert or update on table "films" violates foreign key constraint' }), /n’existe pas/);
  assert.match(describeError({ code: '23514', message: 'new row for relation "images" violates check constraint "images_variants_valid_widths_check"' }), /règles/);
  assert.match(describeError({ code: '42501', message: 'permission denied for table films' }), /pas autorisé/);
  assert.match(describeError({ code: undefined, message: 'TypeError: Failed to fetch' }), /Connexion impossible/);
  assert.ok(describeError({ code: 'XX000', message: 'oops' }).length > 10);
  for (const message of [
    describeError({ code: '23505', message: 'duplicate key' }),
    describeError({ code: '23514', message: 'violates check constraint "images_variants_valid_widths_check"' }),
  ]) {
    assert.equal(message.includes('violates'), false);
  }
});

test('les images, catégories et réseaux encore utilisés sont protégés : la suppression est refusée et nomme les usages', () => {
  const empty = Object.fromEntries(Object.keys(PRIMARY_KEY).map((table) => [table, []]));
  const tables = {
    ...empty,
    images: [{ id: 'img1', storage_folder: 'images/img1', file_name: 'portrait.jpg', width: 100, height: 100, variants: [96], format: 'webp', alt: null, caption: null, focus: '50% 50%', created_at: null, updated_at: null }],
    hero_images: [{ id: 'h1', image_id: 'img1', focus: '50% 50%', sort_order: 1, is_published: true, created_at: null, updated_at: null }],
    categories: [{ id: 'c1', kind: 'film', label: 'Cinéma', slug: 'cinema', sort_order: 1, created_at: null, updated_at: null }],
  } as unknown as Parameters<typeof deletionBlock>[2];
  const image = { id: 'img1' };
  assert.deepEqual(deletionBlock('images', image, tables), ['Portraits du bandeau « h1 »']);
  const category = { id: 'c1', label: 'Cinéma' };
  assert.deepEqual(deletionBlock('categories', category, tables), []);
  // Une ligne feuille se supprime librement ; une ligne qui se cite elle-même ne compte pas.
  assert.deepEqual(deletionBlock('films', { id: 'f1' }, tables), []);
  assert.deepEqual(deletionBlock('social_links', { id: 's1' }, tables), []);
});

test('le formulaire refuse en clair ce que la base refuserait, et laisse passer une ligne valide', () => {
  const spec = SPEC('films');
  // Champs obligatoires.
  assert.deepEqual(formProblems(spec, initialForm(spec, null)), { title: 'Ce champ est obligatoire.', work_type: 'Ce champ est obligatoire.', year: 'Ce champ est obligatoire.', category_id: 'Ce champ est obligatoire.' });
  const valid = { ...initialForm(spec, null), title: 'Le Film', work_type: 'film', year: '2024', category_id: 'c1', link_url: '/cinema' };
  assert.deepEqual(formProblems(spec, valid), {});
  assert.deepEqual(formProblems(spec, { ...valid, link_url: 'http://exemple.fr' }), { link_url: 'Adresse invalide : chemin du site (/theatre) ou adresse https.' });
  assert.deepEqual(formProblems(spec, { ...valid, year: 'vingt' }), { year: 'Un nombre entier est attendu.' });
  // Ce qui part vers la base : nombres en nombres, vide en null.
  const values = toValues(spec, { ...valid, role: '  ', director: 'Quelqu’un' });
  assert.equal(values.year, 2024);
  assert.equal(values.role, null);
  assert.equal(values.director, 'Quelqu’un');
  assert.equal(values.is_published, false);

  const info = SPEC('profile_key_info');
  const texte = { ...initialForm(info, null), label: 'Formation', display: 'text', items: 'Une ligne\nDeuxième ligne' };
  assert.match(formProblems(info, texte).items ?? '', /une seule ligne/);
  assert.equal(formProblems(info, { ...texte, display: 'badges' }).items, undefined);

  const profil = SPEC('site_profile');
  assert.match(formProblems(profil, { ...initialForm(profil, null), name: 'L.-M.', roles: '', contact_email: 'pas-un-mail' }).contact_email ?? '', /invalide/);

  const theatre = SPEC('productions');
  const piece = { ...initialForm(theatre, null), title: 'Pièce', category_id: 'c1', is_featured: true };
  assert.match(formProblems(theatre, piece).featured_label ?? '', /période/);
  assert.equal(formProblems(theatre, { ...piece, featured_label: 'Du 12 au 30 mars' }).featured_label, undefined);

  const media = SPEC('images');
  assert.match(formProblems(media, { ...initialForm(media, null), focus: 'haut' }).focus ?? '', /deux pourcentages/);
  assert.match(formProblems(media, { ...initialForm(media, null), focus: '50% 0%', alt: 'x'.repeat(251) }).alt ?? '', /250 caractères/);
});

test('une ligne existante rouvre son formulaire avec ses valeurs, listes comprises', () => {
  const spec = SPEC('site_profile');
  const form = initialForm(spec, { id: 1, name: 'Louis-Marie', roles: ['Comédien', 'Musicien'], contact_email: 'contact@exemple.fr', bio_image_id: 'i1' });
  assert.equal(form.name, 'Louis-Marie');
  assert.equal(form.roles, 'Comédien\nMusicien');
  assert.equal(form.is_published, undefined);
  assert.deepEqual(toValues(spec, form).roles, ['Comédien', 'Musicien']);
  // Une ligne publiée rouvre cochée.
  const films = SPEC('films');
  assert.equal(initialForm(films, { id: 'f', is_published: true, year: 2020 }).is_published, true);
  assert.equal(initialForm(films, null).is_published, false);
});

test('import : les variantes suivent le pipeline du site, plafonnées à 2560 px, sans agrandissement', () => {
  assert.deepEqual(planWidths(183), [96, 183]);
  assert.deepEqual(planWidths(192), [96, 192]);
  assert.deepEqual(planWidths(120), [96, 120]);
  assert.deepEqual(planWidths(80), [80]);
  assert.deepEqual(planWidths(1512), [96, 192, 320, 480, 640, 960, 1280, 1512]);
  // Au-delà du plafond, l'original est réduit : 16 variantes au plus, la plus grande présente.
  assert.deepEqual(planWidths(6048), [...planWidths(IMPORT_CEILING)]);
  assert.equal(planWidths(6048).at(-1), IMPORT_CEILING);
  assert.ok(planWidths(6048).length <= 16);
  assert.equal(planWidths(0).length, 1);
});

test('import : ce qui est refusé d’emblée, et la ligne que la base attend', () => {
  assert.equal(importProblem({ type: 'image/jpeg', size: 1000 }), null);
  assert.match(importProblem({ type: 'image/heic', size: 1000 }) ?? '', /Format non pris en charge/);
  assert.match(importProblem({ type: '', size: 1000 }) ?? '', /Format non pris en charge/);
  assert.match(importProblem({ type: 'image/jpeg', size: IMPORT_MAX_BYTES + 1 }) ?? '', /trop volumineux/);
  assert.match(importProblem({ type: 'image/png', size: 0 }) ?? '', /vide/);

  assert.equal(formatFor('image/webp'), 'webp');
  assert.equal(formatFor('image/jpeg'), 'jpeg');
  assert.equal(baseName('C:\\Users\\moi\\Photos\\Été 2026\\portrait.jpg'), 'portrait.jpg');
  assert.equal(baseName('../../etc/passwd'), 'passwd');
  assert.equal(baseName('x'.repeat(400) + '.jpg').length, 200);

  const prepared = {
    width: 1512,
    height: 2016,
    format: 'jpeg' as const,
    mime: 'image/jpeg',
    bytes: 400_000,
    previewUrl: 'blob:apercu',
    previewName: 'portrait.jpg',
    files: planWidths(1512).map((width) => ({ width, name: `w${width}.jpeg`, blob: {} as Blob, bytes: 50_000 })),
  };
  const row = importedRow('id-1', 'images/id-1', prepared, { alt: 'Portrait', caption: null, focus: '50% 0%' });
  assert.deepEqual(row, {
    id: 'id-1',
    storage_folder: 'images/id-1',
    file_name: 'portrait.jpg',
    width: 1512,
    height: 2016,
    variants: planWidths(1512),
    format: 'jpeg',
    alt: 'Portrait',
    caption: null,
    focus: '50% 0%',
  });
  // La base n'accepte que ces deux formats, et la plus grande variante doit être présente.
  assert.ok(['webp', 'jpeg'].includes(row.format));
  assert.equal(row.variants.at(-1), row.width);
  assert.throws(() => importedRow('id-1', 'images/id-1', { ...prepared, width: 2048 }, { alt: null, caption: null, focus: '50% 50%' }), /doit figurer parmi les variantes/);
});

test('import : un refus du bucket ou de la base devient un message compréhensible', () => {
  assert.match(describeStorageError({ statusCode: '403', message: 'new row violates row-level security policy for table "objects"' }), /pas autorisé/);
  assert.match(describeStorageError({ statusCode: '409', message: 'The resource already exists' }), /jamais écrasé/);
  assert.match(describeStorageError({ statusCode: '413', message: 'Payload too large' }), /trop volumineux/);
  assert.match(describeStorageError({ message: 'Bucket not found' }), /médiathèque n’est pas disponible/);
  assert.match(describeStorageError({ message: 'TypeError: Failed to fetch' }), /Connexion impossible/);
  assert.ok(describeStorageError({ message: 'x' }).length > 10);
  for (const message of [
    describeStorageError({ statusCode: '403', message: 'new row violates row-level security policy for table "objects"' }),
    describeStorageError({ statusCode: '409', message: 'The resource already exists' }),
  ]) {
    assert.equal(/violates|resource|policy/i.test(message), false);
  }
});

test("publication : chaque refus de la fonction devient une consigne claire, jamais un code technique", () => {
  const refusal = (code: string, status: number) => publishMessage(status, code);
  assert.match(refusal("origin_not_allowed", 403), /origine non autorisée/);
  assert.match(refusal("publication_not_configured", 503), /pas encore configurée/);
  assert.match(refusal("publication_rate_limited", 429), /une minute/);
  assert.match(refusal("publication_in_progress", 409), /déjà en cours/);
  assert.match(refusal("publication_already_finished", 409), /déjà terminée/);
  assert.match(refusal("github_dispatch_uncertain", 502), /Ne pas relancer tout de suite/);
  assert.match(refusal("github_unreachable", 502), /Actions de GitHub/);
  assert.match(refusal("invalid_publication_id", 400), /invalide/);
  // Réponse sans code connu : le statut HTTP décide.
  assert.match(publishMessage(401, null), /session a expiré/);
  assert.match(publishMessage(403, null), /pas autorisé à publier/);
  assert.match(publishMessage(404, null), /pas encore activée/);
  assert.match(publishMessage(503, null), /pas encore configurée/);
  assert.match(publishMessage(undefined, null), /Connexion impossible/);
  assert.match(publishMessage(500, null), /Réessayez dans un instant/);
  for (const message of [refusal("publication_not_configured", 503), refusal("github_unreachable", 502), publishMessage(503, null), publishMessage(500, null)]) {
    assert.equal(/publication_|github_|HTTP|\b5\d\d\b/i.test(message), false);
  }
});

test("publication : une relance réseau reprend le même identifiant, un refus définitif en abandonne l’idée", async () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
  Object.defineProperty(globalThis, "window", { value: { sessionStorage: storage }, configurable: true });
  try {
    const sent: string[] = [];
    let outcome: unknown = null;
    const client = {
      functions: {
        invoke: async (_name: string, options: { body: { publication_id: string } }) => {
          sent.push(options.body.publication_id);
          return outcome;
        },
      },
    } as unknown as TypedClient;

    // Connexion coupée (aucune réponse) : la demande reste en attente et la relance reprend son identifiant.
    outcome = { error: { message: "Failed to fetch" } };
    const cut = await requestPublish(client);
    assert.equal(cut.ok, false);
    if (!cut.ok) assert.match(cut.message, /Connexion impossible/);
    outcome = { error: { message: "Failed to fetch" } };
    await requestPublish(client);
    assert.equal(sent.length, 2);
    assert.equal(sent[1], sent[0]);
    assert.match(sent[0], /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);

    // Refus définitif (403, code en clair) : l’identifiant est abandonné, la demande suivante en crée un autre.
    outcome = { error: { context: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) } };
    const refused = await requestPublish(client);
    assert.equal(refused.ok, false);
    if (!refused.ok) assert.match(refused.message, /pas autorisé à publier/);
    assert.equal(pendingPublicationId(), null);
    outcome = { data: { publication_id: "ignoré", status: "requested" }, error: null };
    const again = await requestPublish(client);
    assert.equal(again.ok, true);
    assert.notEqual(again.ok && again.publicationId, sent[0]);
    assert.equal(pendingPublicationId(), again.ok ? again.publicationId : null);

    // Une demande en attente depuis plus de 40 minutes n’est plus reprise : la base l’a libérée.
    const [key] = [...store.keys()];
    store.set(key, JSON.stringify({ id: sent[2], at: Date.now() - REQUESTED_EXPIRES_MS - 1 }));
    assert.equal(pendingPublicationId(), null);
    assert.equal(store.size, 0);
    forgetPending();
    assert.equal(store.size, 0);
  } finally {
    delete (globalThis as { window?: unknown }).window;
  }
});
