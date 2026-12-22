// Lecture stricte des lignes telles que Supabase les renvoie.
//
// Colonnes et types vérifiés sur le schéma réel (voir `types/supabase.generated.ts`).
// Toute ligne qui ne respecte pas ce contrat rend le build en échec : une donnée mal lue
// ne doit jamais se retrouver sur le site public.
import { z } from 'zod';
import type { Database } from '@/types/supabase.generated';

export type TableName = keyof Database['public']['Tables'];
export type Row<T extends TableName> = Database['public']['Tables'][T]['Row'];
export type Insert<T extends TableName> = Database['public']['Tables'][T]['Insert'];

/** Lignes de toutes les tables, telles que la base les renvoie. */
export type ContentTables = { [T in TableName]: Row<T>[] };

/** Tables de contenu proprement dit : ni les messages, ni l'état de publication. */
export type ContentTable = Exclude<TableName, 'messages' | 'site_state' | 'images'>;
export type ContentRows = { [T in ContentTable]: Insert<T>[] };

/** Clé primaire de chaque table : sert au comptage exact et à la pagination. */
export const PRIMARY_KEY: { [T in TableName]: string } = {
  site_settings: 'id',
  site_profile: 'id',
  profile_key_info: 'id',
  social_links: 'id',
  pages: 'slug',
  images: 'id',
  hero_images: 'id',
  home_cards: 'id',
  home_social_block: 'id',
  home_social_features: 'id',
  categories: 'id',
  films: 'id',
  productions: 'id',
  music_settings: 'id',
  releases: 'id',
  videos: 'id',
  photos: 'id',
  messages: 'id',
  site_state: 'id',
};

const text = z.string().nullable();
const integer = z.number().int().nullable();
const flag = z.boolean().nullable();
const uuid = z.uuid().nullable();
const timestamps = { created_at: text, updated_at: text };
const ordering = { sort_order: integer, is_published: flag };

const categoryKind = z.enum(['film', 'theatre', 'photo']).nullable();
const workType = z.enum(['film', 'serie']).nullable();
const releaseType = z.enum(['album', 'ep', 'single', 'live']).nullable();
const videoKind = z.enum(['showreel', 'clip']).nullable();
const videoPlatform = z.enum(['vimeo', 'youtube', 'spotify', 'soundcloud']).nullable();
const keyInfoDisplay = z.enum(['text', 'badges']).nullable();

export const tableSchemas = {
  site_settings: z.object({ id: z.number().int(), site_url: text, default_title: text, default_description: text, og_image_id: uuid, ...timestamps }),
  site_profile: z.object({
    id: z.number().int(),
    name: text,
    roles: z.array(z.string()).nullable(),
    bio_short: text,
    bio_presentation: text,
    contact_email: text,
    bio_image_id: uuid,
    portrait_image_id: uuid,
    ...timestamps,
  }),
  profile_key_info: z.object({ id: z.uuid(), label: text, display: keyInfoDisplay, items: z.array(z.string()).nullable(), ...ordering, ...timestamps }),
  social_links: z.object({ id: z.uuid(), platform: text, label: text, url: text, ...ordering, ...timestamps }),
  pages: z.object({ slug: z.string(), title: text, description: text, og_image_id: uuid, ...timestamps }),
  images: z.object({
    id: z.uuid(),
    storage_folder: text,
    file_name: text,
    width: integer,
    height: integer,
    variants: z.array(z.number().int()).nullable(),
    format: text,
    alt: text,
    caption: text,
    focus: text,
    ...timestamps,
  }),
  hero_images: z.object({ id: z.uuid(), image_id: uuid, focus: text, ...ordering, ...timestamps }),
  home_cards: z.object({ id: z.uuid(), title: text, subtitle: text, link_label: text, link_url: text, image_id: uuid, ...ordering, ...timestamps }),
  home_social_block: z.object({ id: z.number().int(), text: text, button_label: text, social_link_id: uuid, background_image_id: uuid, is_published: flag, ...timestamps }),
  home_social_features: z.object({ id: z.uuid(), title: text, text: text, ...ordering, ...timestamps }),
  categories: z.object({ id: z.uuid(), kind: categoryKind, label: text, slug: text, sort_order: integer, ...timestamps }),
  films: z.object({
    id: z.uuid(),
    title: text,
    work_type: workType,
    year: integer,
    category_id: uuid,
    category_kind: categoryKind,
    role: text,
    director: text,
    production: text,
    poster_image_id: uuid,
    link_url: text,
    ...ordering,
    ...timestamps,
  }),
  productions: z.object({
    id: z.uuid(),
    title: text,
    year_label: text,
    year: integer,
    category_id: uuid,
    category_kind: categoryKind,
    role: text,
    director: text,
    venue: text,
    company: text,
    poster_image_id: uuid,
    is_featured: flag,
    featured_label: text,
    ...ordering,
    ...timestamps,
  }),
  music_settings: z.object({ id: z.number().int(), tagline: text, intro: text, hero_image_id: uuid, ...timestamps }),
  releases: z.object({
    id: z.uuid(),
    title: text,
    release_type: releaseType,
    release_year: integer,
    genre: text,
    cover_image_id: uuid,
    link_url: text,
    ...ordering,
    ...timestamps,
  }),
  videos: z.object({ id: z.uuid(), kind: videoKind, title: text, platform: videoPlatform, video_id: text, year: integer, ...ordering, ...timestamps }),
  photos: z.object({ id: z.uuid(), image_id: uuid, category_id: uuid, category_kind: categoryKind, title: text, ...ordering, ...timestamps }),
  messages: z.object({ id: z.uuid(), name: text, email: text, message: text, is_read: flag, is_archived: flag, ...timestamps }),
  // Colonnes ajoutées par la migration `secure_publication_state_and_callbacks` (17 décembre
  // 2026), lues par l'administration : suivi des trois identifiants et raison d'un échec.
  site_state: z.object({
    id: z.number().int(),
    publish_requested_at: text,
    last_published_at: text,
    last_deploy_status: text,
    last_deploy_id: text,
    published_snapshot_at: text,
    publication_id: uuid,
    github_run_id: text,
    cloudflare_deployment_id: text,
    last_deploy_detail: text,
    ...timestamps,
  }),
} satisfies { [T in TableName]: z.ZodType<Row<T>> };

export interface ParsedTables {
  tables: ContentTables;
  /** Bloquants : une ligne illisible empêche la publication. */
  problems: string[];
  /** Colonnes reçues mais absentes du contrat : signalent une évolution du schéma. */
  unknownColumns: string[];
}

/** Valide toutes les lignes. Ne lance jamais : tout écart est retourné dans `problems`. */
export function parseTables(raw: { [T in TableName]: unknown[] }): ParsedTables {
  const tables = {} as ContentTables;
  const problems: string[] = [];
  const unknownColumns: string[] = [];

  for (const name of Object.keys(tableSchemas) as TableName[]) {
    const schema = tableSchemas[name];
    const known = new Set(Object.keys(schema.shape));
    const rows: Row<typeof name>[] = [];

    raw[name].forEach((item, index) => {
      if (typeof item !== 'object' || item === null) {
        problems.push(`${name}[${index}] : ligne illisible.`);
        return;
      }
      for (const column of Object.keys(item)) {
        if (!known.has(column)) unknownColumns.push(`${name}.${column}`);
      }
      const result = schema.safeParse(item);
      if (!result.success) {
        for (const issue of result.error.issues) {
          problems.push(`${name}[${index}].${issue.path.join('.') || '(ligne)'} : ${issue.message}`);
        }
        return;
      }
      rows.push(result.data as Row<typeof name>);
    });

    tables[name] = rows as never;
  }

  return { tables, problems, unknownColumns: [...new Set(unknownColumns)].sort() };
}
