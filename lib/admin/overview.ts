// Lecture de l'ensemble du contenu pour l'espace d'administration, et résumés du tableau de bord.

import type { AdminRole } from '@/lib/admin/roles';
import { listAllRows, type TypedClient } from '@/lib/content/list';
import { PRIMARY_KEY, type ContentTables, type Row, type TableName } from '@/lib/content/tables';

export type Section = 'profil' | 'accueil' | 'cinema' | 'theatre' | 'musique' | 'photos' | 'referencement' | 'medias' | 'messages';

export const SECTION_LABEL: Record<Section, string> = {
  profil: 'Mes informations',
  accueil: "Page d'accueil",
  cinema: 'Films et séries',
  theatre: 'Théâtre',
  musique: 'Musique',
  photos: 'Photos',
  referencement: 'Référencement',
  medias: 'Images',
  messages: 'Messages',
};

export function sectionHref(section: Section): string {
  return section === 'profil' ? '/admin/profil' : `/admin/${section}`;
}

export const TABLE_LABEL: Partial<Record<TableName, string>> = {
  hero_images: "Portraits du bandeau",
  home_cards: "Cartes de découverte",
  home_social_block: 'Bloc du réseau social',
  home_social_features: 'Encarts du bloc social',
  films: 'Films et séries',
  productions: 'Théâtre',
  releases: 'Sorties musicales',
  videos: 'Clips et bande démo',
  photos: 'Photos',
  categories: 'Catégories',
  profile_key_info: 'Informations clés',
  social_links: 'Réseaux sociaux',
  images: 'Images',
  pages: 'Pages',
  site_settings: 'Réglages du site',
  site_profile: 'Identité et biographie',
  music_settings: "Textes de la page Musique",
  messages: 'Messages reçus',
  site_state: 'État de publication',
};

export const TABLE_SECTION: Partial<Record<TableName, Section>> = {
  hero_images: 'accueil',
  home_cards: 'accueil',
  home_social_block: 'accueil',
  home_social_features: 'accueil',
  films: 'cinema',
  videos: 'cinema',
  productions: 'theatre',
  releases: 'musique',
  photos: 'photos',
  categories: 'photos',
  images: 'medias',
  pages: 'referencement',
  site_settings: 'referencement',
  profile_key_info: 'profil',
  social_links: 'profil',
  site_profile: 'profil',
  music_settings: 'musique',
  messages: 'messages',
};

// Colonne qui nomme une ligne, pour les listes et le journal des modifications.
const TITLE_COLUMN: Partial<Record<TableName, string>> = {
  films: 'title',
  productions: 'title',
  releases: 'title',
  videos: 'title',
  photos: 'title',
  home_cards: 'title',
  home_social_features: 'title',
  pages: 'slug',
  social_links: 'platform',
  profile_key_info: 'label',
  categories: 'label',
  images: 'file_name',
  site_settings: 'site_url',
  messages: 'name',
};

// Libellés de l'état de publication. `last_deploy_status` est un texte libre en base :
// une valeur inconnue est affichée telle quelle. La base écrit `failed`, jamais `failure`.
const DEPLOY_LABELS: Record<string, string> = {
  idle: 'Aucune publication en cours',
  requested: 'Publication demandée',
  building: 'Publication en cours',
  success: 'Site à jour',
  failed: 'Échec de la dernière publication',
  pending: 'En attente',
};

export interface Overview {
  tables: ContentTables;
  siteState: Row<'site_state'> | null;
}

export async function loadOverview(client: TypedClient, role: AdminRole | null): Promise<Overview> {
  const tables = {} as ContentTables;
  for (const table of Object.keys(PRIMARY_KEY) as TableName[]) {
    // Les messages ne sont lus que par l'administrateur : le compte « publisher » n'y a pas accès.
    tables[table] = (table === 'messages' && role !== 'admin' ? [] : await listAllRows(client, table)) as never;
  }
  let siteState: Row<'site_state'> | null = null;
  try {
    siteState = (await listAllRows(client, 'site_state'))[0] ?? null;
  } catch {
    // Lecture non autorisée pour ce rôle : l'état de publication n'est tout simplement pas affiché.
  }
  return { tables, siteState };
}

export function deployLabel(status: string | null | undefined): string | null {
  if (!status) return null;
  return DEPLOY_LABELS[status] ?? status;
}

/** Vrai si la date est plus récente que la dernière mise en ligne (ou s'il n'y en a jamais eu). */
export function changedAfter(iso: string | null | undefined, since: string | null | undefined): boolean {
  if (!iso) return false;
  if (!since) return true;
  return Date.parse(iso) > Date.parse(since);
}

export function rowTitle(table: TableName, row: Record<string, unknown>): string {
  const column = TITLE_COLUMN[table] ?? 'id';
  const value = row[column];
  return typeof value === 'string' && value.trim() ? value : String(row.id ?? '—');
}

function count(table: TableName, rows: Record<string, unknown>[], lastPublishedAt: string | null) {
  return {
    published: rows.filter((row) => row.is_published !== false).length,
    drafts: rows.filter((row) => row.is_published === false).length,
    pending: rows.filter((row) => changedAfter(row.updated_at as string | null, lastPublishedAt)).length,
  };
}

export interface Summary {
  table: TableName;
  label: string;
  href: string;
  published: number;
  drafts: number;
  pending: number;
}

export interface Change {
  table: TableName;
  label: string;
  href: string;
  title: string;
  updatedAt: string;
}

// Listes que le client fait vivre au quotidien.
const CONTENT_TABLES: TableName[] = ['films', 'productions', 'photos', 'releases', 'videos', 'hero_images', 'home_cards', 'profile_key_info', 'social_links'];
// Réglages sans brouillon : on signale seulement qu'ils ont changé depuis la dernière mise en ligne.
const SETTINGS_TABLES: TableName[] = ['site_profile', 'site_settings', 'music_settings', 'home_social_block'];

export function summarize(tables: ContentTables, lastPublishedAt: string | null) {
  const build = (table: TableName): Summary => {
    const rows = tables[table] as unknown as Record<string, unknown>[];
    const section = TABLE_SECTION[table] ?? 'profil';
    return {
      table,
      label: TABLE_LABEL[table] ?? table,
      href: sectionHref(section),
      ...count(table, rows, lastPublishedAt),
    };
  };
  const contents = CONTENT_TABLES.map(build);
  const settings = SETTINGS_TABLES.map(build);
  const unreadMessages = (tables.messages as unknown as Record<string, unknown>[]).filter((row) => row.is_read !== true).length;
  return {
    contents,
    settings,
    unreadMessages,
    pendingTotal: [...contents, ...settings].reduce((sum, item) => sum + item.pending, 0),
  };
}

/** Dernières lignes modifiées, tous contenus confondus. */
export function recentChanges(tables: ContentTables, limit: number): Change[] {
  const changes: Change[] = [];
  for (const table of [...CONTENT_TABLES, ...SETTINGS_TABLES]) {
    const section = TABLE_SECTION[table] ?? 'profil';
    for (const row of tables[table] as unknown as Record<string, unknown>[]) {
      const updatedAt = row.updated_at;
      if (typeof updatedAt !== 'string') continue;
      changes.push({
        table,
        label: TABLE_LABEL[table] ?? table,
        href: sectionHref(section),
        title: rowTitle(table, row),
        updatedAt,
      });
    }
  }
  return changes.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, limit);
}
