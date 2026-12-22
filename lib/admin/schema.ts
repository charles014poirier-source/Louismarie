// Description des contenus modifiables : de quoi fabriquer, pour toutes les tables, des
// formulaires et des actions qui se ressemblent. Les pages d'administration ne déclarent que
// leurs listes et leurs fiches ; ce qui est modifiable, obligatoire et dans quel ordre est dit
// ici, une seule fois.
//
// Les règles de la base restent la référence : un formulaire empêche les erreurs visibles, et
// tout refus de la base est traduit en clair (voir `describeError`).

import type { TableName } from '@/lib/content/tables';

export type FieldType =
  | 'text'
  | 'textarea'
  | 'number'
  /** Chemin du site (/theatre) ou adresse https. */
  | 'url'
  | 'email'
  /** Point de recadrage d'une image : « 50% 0% ». */
  | 'focus'
  | 'select'
  | 'boolean'
  | 'list'
  /** Une image de la médiathèque (`*_image_id`). */
  | 'image'
  /** Une catégorie d'un type donné (`category_id`). */
  | 'category'
  /** Un réseau social (`social_link_id`). */
  | 'social';

export interface FieldSpec {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Longueur maximale acceptée par la base. */
  maxLength?: number;
  /** Explication affichée sous le champ. */
  help?: string;
  /** Valeurs proposées : les seules possibles pour un choix, de simples suggestions pour un texte. */
  options?: { value: string; label: string }[];
  /** Pour une catégorie : le type attendu. */
  kind?: 'film' | 'theatre' | 'photo';
  /** Ne se modifie plus après création (clé d'une page, type d'une catégorie…). */
  lockedAfterCreation?: boolean;
}

export interface TableSpec {
  /** « Films et séries » */
  label: string;
  /** « un film » */
  singular: string;
  /** Colonne qui nomme la ligne. */
  title: string;
  /** Colonne d'ordre d'affichage, quand la table en a une. */
  ordering: 'sort_order' | null;
  /** La table a une colonne `is_published`. */
  publishable: boolean;
  /** Fiche unique : ni création ni suppression, seulement modification. */
  singleton: boolean;
  /** La suppression est proposée (une ligne encore utilisée reste protégée). */
  deletable: boolean;
  fields: FieldSpec[];
}

const CHOICE = (...entries: [string, string][]) => entries.map(([value, label]) => ({ value, label }));

const PAGES = CHOICE(['/', 'Accueil'], ['/cinema', 'Cinéma'], ['/theatre', 'Théâtre'], ['/musique', 'Musique'], ['/photos', 'Photos'], ['/infos', 'Infos']);
const PLATFORMS = CHOICE(['facebook', 'Facebook'], ['youtube', 'YouTube'], ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['spotify', 'Spotify'], ['soundcloud', 'SoundCloud'], ['vimeo', 'Vimeo'], ['linkedin', 'LinkedIn']);

/** Ce qui est modifiable, table par table. Les tables absentes ne se modifient pas ici. */
export const TABLE_SPECS: Partial<Record<TableName, TableSpec>> = {
  site_profile: {
    label: 'Identité et coordonnées',
    singular: 'le profil',
    title: 'name',
    ordering: null,
    publishable: false,
    singleton: true,
    deletable: false,
    fields: [
      { key: 'name', label: 'Nom', type: 'text', required: true },
      { key: 'roles', label: 'Métiers', type: 'list', required: true, help: 'Un métier par ligne, quatre au plus.' },
      { key: 'contact_email', label: 'Adresse e-mail de contact', type: 'email', required: true },
      { key: 'bio_short', label: 'Biographie courte', type: 'textarea' },
      { key: 'bio_presentation', label: 'Présentation', type: 'textarea' },
      { key: 'bio_image_id', label: 'Photo de la biographie', type: 'image', required: true },
      { key: 'portrait_image_id', label: 'Portrait de la page Infos', type: 'image', required: true },
    ],
  },
  site_settings: {
    label: 'Réglages du site',
    singular: 'les réglages du site',
    title: 'site_url',
    ordering: null,
    publishable: false,
    singleton: true,
    deletable: false,
    fields: [
      { key: 'site_url', label: 'Adresse du site', type: 'url', required: true, help: 'Adresse complète, en https.' },
      { key: 'default_title', label: 'Titre par défaut', type: 'text' },
      { key: 'default_description', label: 'Description par défaut', type: 'textarea' },
      { key: 'og_image_id', label: 'Image de partage', type: 'image', required: true, help: 'Image affichée quand le site est partagé sur un réseau social.' },
    ],
  },
  music_settings: {
    label: 'Textes de la page Musique',
    singular: 'les textes de la page Musique',
    title: 'tagline',
    ordering: null,
    publishable: false,
    singleton: true,
    deletable: false,
    fields: [
      { key: 'tagline', label: 'Slogan', type: 'text' },
      { key: 'intro', label: 'Introduction', type: 'textarea' },
      { key: 'hero_image_id', label: "Image d'en-tête", type: 'image' },
    ],
  },
  home_social_block: {
    label: 'Bloc du réseau social',
    singular: 'le bloc du réseau social',
    title: 'button_label',
    ordering: null,
    publishable: true,
    singleton: true,
    deletable: false,
    fields: [
      { key: 'text', label: 'Texte', type: 'textarea', required: true },
      { key: 'button_label', label: 'Libellé du bouton', type: 'text', required: true },
      { key: 'social_link_id', label: 'Réseau mis en avant', type: 'social', required: true },
      { key: 'background_image_id', label: 'Image de fond', type: 'image', required: true },
    ],
  },
  profile_key_info: {
    label: 'Informations clés',
    singular: 'une information clé',
    title: 'label',
    ordering: 'sort_order',
    publishable: true,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'label', label: 'Intitulé', type: 'text', required: true },
      { key: 'display', label: 'Affichage', type: 'select', required: true, options: CHOICE(['text', 'Texte'], ['badges', 'Badges']), lockedAfterCreation: true },
      { key: 'items', label: 'Contenu', type: 'list', required: true, help: 'Texte : une seule ligne. Badges : un badge par ligne.' },
    ],
  },
  social_links: {
    label: 'Réseaux sociaux',
    singular: 'un réseau social',
    title: 'platform',
    ordering: 'sort_order',
    publishable: true,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'platform', label: 'Réseau', type: 'text', required: true, options: PLATFORMS, lockedAfterCreation: true, help: 'Le nom du réseau, en minuscules et sans accent (facebook, youtube…).' },
      { key: 'label', label: 'Nom affiché', type: 'text', required: true },
      { key: 'url', label: 'Adresse de la page', type: 'url', required: true, help: 'Adresse complète, en https.' },
    ],
  },
  pages: {
    label: 'Pages',
    singular: 'une page',
    title: 'slug',
    ordering: null,
    publishable: false,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'slug', label: 'Page', type: 'select', required: true, options: PAGES, lockedAfterCreation: true },
      { key: 'title', label: 'Titre', type: 'text', required: true },
      { key: 'description', label: 'Description', type: 'textarea' },
      { key: 'og_image_id', label: 'Image de partage', type: 'image' },
    ],
  },
  hero_images: {
    label: "Portraits du bandeau",
    singular: "un portrait du bandeau",
    title: 'image_id',
    ordering: 'sort_order',
    publishable: true,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'image_id', label: 'Portrait', type: 'image', required: true },
      { key: 'focus', label: 'Point de recadrage', type: 'focus', required: true, help: 'Où le regard se pose : horizontale puis verticale. Par exemple 50% 0% pour cadrer en haut.' },
    ],
  },
  home_cards: {
    label: 'Cartes de découverte',
    singular: 'une carte',
    title: 'title',
    ordering: 'sort_order',
    publishable: true,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'title', label: 'Titre', type: 'text', required: true },
      { key: 'subtitle', label: 'Sous-titre', type: 'text' },
      { key: 'link_label', label: 'Libellé du lien', type: 'text', required: true },
      { key: 'link_url', label: 'Adresse du lien', type: 'url', required: true, help: 'Chemin du site (/theatre) ou adresse https.' },
      { key: 'image_id', label: 'Image', type: 'image', required: true },
    ],
  },
  home_social_features: {
    label: 'Encarts du bloc social',
    singular: 'un encart',
    title: 'title',
    ordering: 'sort_order',
    publishable: true,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'title', label: 'Titre', type: 'text', required: true },
      { key: 'text', label: 'Texte', type: 'textarea', required: true },
    ],
  },
  categories: {
    label: 'Catégories',
    singular: 'une catégorie',
    title: 'label',
    ordering: 'sort_order',
    publishable: false,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'kind', label: 'Utilisée par', type: 'select', required: true, options: CHOICE(['film', 'Films et séries'], ['theatre', 'Théâtre'], ['photo', 'Galerie photos']), lockedAfterCreation: true },
      { key: 'label', label: 'Nom', type: 'text', required: true },
      { key: 'slug', label: 'Identifiant', type: 'text', required: true, lockedAfterCreation: true, help: 'Sans espaces ni accents (court-metrage, scene…) : il sert dans les adresses.' },
    ],
  },
  films: {
    label: 'Films et séries',
    singular: 'un film',
    title: 'title',
    ordering: 'sort_order',
    publishable: true,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'title', label: 'Titre', type: 'text', required: true },
      { key: 'work_type', label: 'Type', type: 'select', required: true, options: CHOICE(['film', 'Film'], ['serie', 'Série']) },
      { key: 'year', label: 'Année', type: 'number', required: true },
      { key: 'category_id', label: 'Catégorie', type: 'category', kind: 'film', required: true },
      { key: 'role', label: 'Rôle', type: 'text' },
      { key: 'director', label: 'Réalisateur', type: 'text' },
      { key: 'production', label: 'Production', type: 'text' },
      { key: 'poster_image_id', label: 'Affiche', type: 'image' },
      { key: 'link_url', label: 'Lien', type: 'url', help: 'Chemin du site ou adresse https, facultatif.' },
    ],
  },
  productions: {
    label: 'Productions de théâtre',
    singular: 'une production',
    title: 'title',
    ordering: 'sort_order',
    publishable: true,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'title', label: 'Titre', type: 'text', required: true },
      { key: 'year_label', label: 'Années affichées', type: 'text', help: 'Par exemple 2023 ou 2022 – 2024.' },
      { key: 'year', label: 'Année de tri', type: 'number', help: 'Sert à classer la production.' },
      { key: 'category_id', label: 'Catégorie', type: 'category', kind: 'theatre', required: true },
      { key: 'role', label: 'Rôle', type: 'text' },
      { key: 'director', label: 'Mise en scène', type: 'text' },
      { key: 'venue', label: 'Lieu', type: 'text' },
      { key: 'company', label: 'Compagnie', type: 'text' },
      { key: 'poster_image_id', label: 'Affiche', type: 'image' },
      { key: 'is_featured', label: "À l'affiche", type: 'boolean', help: "Fait apparaître le spectacle en haut de la page Théâtre. Il lui faut alors une période affichée et une affiche." },
      { key: 'featured_label', label: "Période affichée", type: 'text', help: "Par exemple « Du 12 au 30 mars » : affiché avec la mention « À l'affiche »." },
    ],
  },
  releases: {
    label: 'Sorties musicales',
    singular: 'une sortie',
    title: 'title',
    ordering: 'sort_order',
    publishable: true,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'title', label: 'Titre', type: 'text', required: true },
      { key: 'release_type', label: 'Type', type: 'select', required: true, options: CHOICE(['album', 'Album'], ['ep', 'EP'], ['single', 'Single'], ['live', 'Live']) },
      { key: 'release_year', label: 'Année', type: 'number', required: true },
      { key: 'genre', label: 'Genre', type: 'text' },
      { key: 'cover_image_id', label: 'Pochette', type: 'image' },
      { key: 'link_url', label: "Lien d'écoute", type: 'url', help: 'Adresse https de la page d’écoute, facultatif.' },
    ],
  },
  videos: {
    label: 'Bande démo et clips',
    singular: 'une vidéo',
    title: 'title',
    ordering: 'sort_order',
    publishable: true,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'kind', label: 'Type', type: 'select', required: true, options: CHOICE(['showreel', 'Bande démo'], ['clip', 'Clip']) },
      { key: 'title', label: 'Titre', type: 'text', required: true },
      { key: 'platform', label: 'Plateforme', type: 'select', required: true, options: CHOICE(['vimeo', 'Vimeo'], ['youtube', 'YouTube'], ['spotify', 'Spotify'], ['soundcloud', 'SoundCloud']) },
      { key: 'video_id', label: 'Identifiant de la vidéo', type: 'text', required: true, help: 'La fin de l’adresse de la vidéo, après le dernier /.' },
      { key: 'year', label: 'Année', type: 'number' },
    ],
  },
  photos: {
    label: 'Photos de la galerie',
    singular: 'une photo',
    title: 'title',
    ordering: 'sort_order',
    publishable: true,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'image_id', label: 'Photo', type: 'image', required: true },
      { key: 'category_id', label: 'Catégorie', type: 'category', kind: 'photo', required: true },
      { key: 'title', label: 'Titre', type: 'text', help: 'Affiché dans la visionneuse.' },
    ],
  },
  images: {
    label: 'Images',
    singular: 'une image',
    title: 'file_name',
    ordering: null,
    publishable: false,
    singleton: false,
    deletable: true,
    fields: [
      { key: 'alt', label: 'Texte alternatif', type: 'text', maxLength: 250, help: 'Décrit l’image pour les visiteurs qui ne la voient pas.' },
      { key: 'caption', label: 'Légende', type: 'text', maxLength: 200, help: 'Affichée sous l’image, dans la galerie.' },
      { key: 'focus', label: 'Point de recadrage', type: 'focus', required: true, help: 'Où le regard se pose : horizontale puis verticale (50% 50% pour le centre).' },
    ],
  },
};

/** Colonnes jamais écrites par un formulaire : la base les gère. */
const READ_ONLY = new Set(['id', 'created_at', 'updated_at', 'category_kind', 'storage_folder', 'file_name', 'width', 'height', 'variants', 'format']);

export function isEditable(table: TableName): table is Exclude<keyof typeof TABLE_SPECS, never> {
  return Object.prototype.hasOwnProperty.call(TABLE_SPECS, table);
}

export function specOf(table: TableName): TableSpec | undefined {
  return TABLE_SPECS[table];
}

/** Valeurs d'une ligne que le formulaire peut modifier. */
export function editableValues(table: TableName, row: Record<string, unknown>): Record<string, unknown> {
  const spec = specOf(table);
  if (!spec) return {};
  return Object.fromEntries(Object.entries(row).filter(([key]) => !READ_ONLY.has(key) && spec.fields.some((field) => field.key === key)));
}
