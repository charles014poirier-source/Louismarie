// Sélection de ce qui part sur le site public : les lignes publiées, rien qu'elles,
// et les médias qu'elles référencent.

import { PRIMARY_KEY, type ContentTables, type TableName } from '@/lib/content/tables';

// Tables dotées d'un état de publication. Les autres (réglages, catégories, médiathèque,
// messages, état du site) n'ont pas de brouillon.
const WITH_PUBLISHED_FLAG = new Set<TableName>([
  'profile_key_info',
  'social_links',
  'hero_images',
  'home_cards',
  'home_social_block',
  'home_social_features',
  'films',
  'productions',
  'releases',
  'videos',
  'photos',
]);

/**
 * Ne garde que les lignes publiées. Une ligne dont l'état est inconnu (`null`) est
 * traitée comme un brouillon : dans le doute, rien ne part en ligne.
 */
export function selectPublished(tables: ContentTables): ContentTables {
  const kept = {} as ContentTables;
  for (const name of Object.keys(PRIMARY_KEY) as TableName[]) {
    const rows = tables[name] as unknown as { is_published?: boolean | null }[];
    kept[name] = (WITH_PUBLISHED_FLAG.has(name)
      ? rows.filter((row) => row.is_published === true)
      : rows) as never;
  }
  return kept;
}

/** Identifiants de toutes les images référencées par les lignes fournies. */
export function referencedImageIds(tables: ContentTables): Set<string> {
  const ids = new Set<string>();
  const add = (value: string | null | undefined) => {
    if (value) ids.add(value);
  };

  for (const row of tables.site_settings) add(row.og_image_id);
  for (const row of tables.site_profile) {
    add(row.bio_image_id);
    add(row.portrait_image_id);
  }
  for (const row of tables.hero_images) add(row.image_id);
  for (const row of tables.home_cards) add(row.image_id);
  for (const row of tables.home_social_block) add(row.background_image_id);
  for (const row of tables.films) add(row.poster_image_id);
  for (const row of tables.productions) add(row.poster_image_id);
  for (const row of tables.music_settings) add(row.hero_image_id);
  for (const row of tables.releases) add(row.cover_image_id);
  for (const row of tables.photos) add(row.image_id);
  return ids;
}
