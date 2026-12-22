// Écritures de l'administration : créer, modifier, supprimer, réorganiser.
//
// Tout passe par la session du compte connecté : les politiques RLS de Supabase décident en
// dernier ressort, et un refus est toujours traduit en clair pour la personne qui clique.
// La base ne génère aucun identifiant : les nouvelles lignes en reçoivent un ici.

import type { TypedClient } from '@/lib/content/list';
import { PRIMARY_KEY, type ContentTables, type TableName } from '@/lib/content/tables';
import { TABLE_LABEL, rowTitle } from './overview';
import { specOf } from './schema';

export type Values = Record<string, unknown>;
export type Outcome = { ok: true } | { ok: false; message: string };

/** Un refus de la base, en clair. Le message technique n'est jamais montré tel quel. */
export function describeError(error: { code?: string; message: string }): string {
  const column = error.message.match(/null value in column "(\w+)"/)?.[1];
  switch (error.code) {
    case '23505':
      return 'Cette valeur existe déjà : deux lignes ne peuvent pas porter le même intitulé ou le même identifiant.';
    case '23502':
      return `Un champ obligatoire manque${column ? ` (« ${column} »)` : ''}.`;
    case '23503':
      return 'Un élément auquel cette ligne renvoie n’existe pas (catégorie, image ou réseau social).';
    case '23514':
      return 'Une valeur ne respecte pas les règles de ce contenu. Vérifiez les champs signalés.';
    case '22P02':
      return 'Un nombre est attendu à la place d’un texte.';
    case '42501':
      return 'Votre compte n’est pas autorisé à faire cette modification.';
    case 'PGRST204':
      return 'La base a changé depuis cette version de l’administration : recharger la page.';
    default:
      break;
  }
  if (/fetch|network|Failed|Load failed/i.test(error.message)) return 'Connexion impossible : vérifiez votre accès à Internet, puis réessayez.';
  return 'La modification a été refusée. Réessayez ; si cela persiste, vérifiez les champs saisie.';
}

export function keyOf(table: TableName, row: Record<string, unknown>): string | number {
  const key = row[PRIMARY_KEY[table]];
  if (key === undefined || key === null) throw new Error(`Ligne de ${table} sans clé primaire.`);
  return key as string | number;
}

// Colonnes qu'aucune écriture ne porte : la base les gère.
const NEVER_WRITTEN = new Set(['id', 'created_at', 'updated_at', 'category_kind']);
const writable = (values: Values) => Object.fromEntries(Object.entries(values).filter(([key]) => !NEVER_WRITTEN.has(key)));

/** Identifiant d'une nouvelle ligne : la table le demande, la base ne le fabrique pas. */
function newKey(table: TableName): string {
  return crypto.randomUUID();
}

/** Valeurs d'une création, dans l'ordre d'affichage, en brouillon par défaut. */
export function insertValues(table: TableName, values: Values, existing: Record<string, unknown>[]): Values {
  const spec = specOf(table);
  const row: Values = { ...writable(values) };
  if (PRIMARY_KEY[table] !== 'slug' && !spec?.singleton) row.id = newKey(table);
  if (spec?.publishable && row.is_published === undefined) row.is_published = false;
  if (spec?.ordering && typeof row[spec.ordering] !== 'number') {
    const orders = existing.map((item) => (typeof item[spec.ordering!] === 'number' ? (item[spec.ordering!] as number) : 0));
    row[spec.ordering] = orders.length ? Math.max(...orders) + 1 : 1;
  }
  return row;
}

export async function createRow(client: TypedClient, table: TableName, values: Values, existing: Record<string, unknown>[]): Promise<Outcome> {
  const { error } = await client.from(table).insert(insertValues(table, values, existing) as never);
  return error ? { ok: false, message: describeError(error) } : { ok: true };
}

export async function updateRow(client: TypedClient, table: TableName, key: string | number, values: Values): Promise<Outcome> {
  const { error } = await client.from(table).update(writable(values) as never).eq(PRIMARY_KEY[table], key);
  return error ? { ok: false, message: describeError(error) } : { ok: true };
}

export async function deleteRow(client: TypedClient, table: TableName, key: string | number): Promise<Outcome> {
  const { error } = await client.from(table).delete().eq(PRIMARY_KEY[table], key);
  return error ? { ok: false, message: describeError(error) } : { ok: true };
}

/**
 * Échange deux lignes voisines dans l'ordre d'affichage. En cas de refus de la seconde
 * écriture, la première est remise en place : l'ordre ne reste jamais à moitié changé.
 */
export async function swapOrder(client: TypedClient, table: TableName, first: Record<string, unknown>, second: Record<string, unknown>): Promise<Outcome> {
  const column = specOf(table)?.ordering;
  if (!column || typeof first[column] !== 'number' || typeof second[column] !== 'number') {
    return { ok: false, message: 'Ce contenu ne se réorganise pas.' };
  }
  const firstKey = keyOf(table, first);
  const secondKey = keyOf(table, second);
  const moved = await updateRow(client, table, firstKey, { [column]: second[column] });
  if (!moved.ok) return moved;
  const other = await updateRow(client, table, secondKey, { [column]: first[column] });
  if (!other.ok) await updateRow(client, table, firstKey, { [column]: first[column] });
  return other;
}

/** Colonnes qui désignent une image, une catégorie ou un réseau social, table par table. */
const REFERENCES: Partial<Record<TableName, string[]>> = {
  site_settings: ['og_image_id'],
  site_profile: ['bio_image_id', 'portrait_image_id'],
  music_settings: ['hero_image_id'],
  pages: ['og_image_id'],
  hero_images: ['image_id'],
  home_cards: ['image_id'],
  home_social_block: ['social_link_id', 'background_image_id'],
  films: ['category_id', 'poster_image_id'],
  productions: ['category_id', 'poster_image_id'],
  releases: ['cover_image_id'],
  photos: ['category_id', 'image_id'],
};

/**
 * Pourquoi une ligne ne peut pas être supprimée : elle est encore utilisée. La base refuserait
 * de toute façon ; le formulaire le dit avant, et nomme ce qui l'utilise.
 */
export function deletionBlock(table: TableName, row: Record<string, unknown>, tables: ContentTables): string[] {
  const key = keyOf(table, row);
  if (table !== 'images' && table !== 'categories' && table !== 'social_links') return [];
  const used: string[] = [];
  for (const [name, columns] of Object.entries(REFERENCES) as [TableName, string[]][]) {
    for (const line of tables[name] as unknown as Record<string, unknown>[]) {
      if (name === table && keyOf(table, line) === key) continue;
      if (columns.some((column) => line[column] === key)) {
        const title = rowTitle(name, line);
        used.push(`${TABLE_LABEL[name] ?? name} « ${title} »`);
      }
    }
  }
  return used.sort((a, b) => a.localeCompare(b, 'fr'));
}
