// -------------------------------------------------------------------------
// Types du projet Supabase.
//
// ÉTAT PROVISOIRE : ce fichier a été écrit à la main à partir d'une vérification en lecture
// seule du schéma réel (16 décembre 2026) : noms et types des colonnes confirmés pour les
// 19 tables. Ce que cette vérification ne montre PAS : les colonnes interdites à NULL, les
// valeurs par défaut, les contraintes d'unicité et les valeurs admises de `last_deploy_status`.
// Par prudence, toutes les colonnes de contenu sont donc typées comme pouvant être nulles.
//
// Dès qu'un accès est disponible (`npx supabase login` ou `SUPABASE_ACCESS_TOKEN`), remplacer
// ce fichier par la génération officielle, qui reprend la même forme :
//   npm run gen:types
//
// Ce que des essais d'écriture toujours rejetés (17 décembre 2026, `npm run preflight`) ont
// établi depuis, et que les types ci-dessous restent prudents sur :
//   - la base ne génère aucun identifiant : `id` est obligatoire sur toutes les tables à clé
//     UUID, la migration le fournit ;
//   - `images` : storage_folder, width, height, variants, format et focus sont interdits à
//     NULL ; le dossier doit être `images/<id>` ; les variantes (migration
//     `allow_original_image_variant_widths`, vérifiée le 17 décembre 2026) : 1 à 16 largeurs
//     entières de 1 à 8192, aucune au-delà de la largeur déclarée, la plus grande largeur
//     déclarée obligatoirement présente ; focus au format « xx% yy% » ; alt ≤ 250, caption ≤ 200 ;
//   - `site_state.last_deploy_status` vaut `failed`, jamais `failure` ;
//   - `profile_key_info` : une ligne « texte » porte un seul élément.
//
// Intégré depuis la migration `secure_publication_state_and_callbacks` (déjà appliquée au
// projet le 17 décembre 2026, à ne pas réexécuter — copie dans supabase/migrations/) :
//   - `site_state` : publication_id, github_run_id, cloudflare_deployment_id (suivi des trois
//     identifiants d'une publication) et last_deploy_detail (raison d'un échec, 300 caractères) ;
//   - table `deploy_callback_nonces` et trois fonctions SQL réservées à la clé de service :
//     `claim_publication`, `mark_publication_dispatch_failed`, `record_deploy_callback`.
//     Ni la table ni les fonctions ne sont accessibles à un compte ; elles ne sont donc pas
//     lues par le site et ne figurent pas dans `lib/content/tables.ts`.
// -------------------------------------------------------------------------

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type CategoryKind = 'film' | 'theatre' | 'photo';
export type WorkType = 'film' | 'serie';
export type ReleaseType = 'album' | 'ep' | 'single' | 'live';
export type VideoKind = 'showreel' | 'clip';
export type VideoPlatform = 'vimeo' | 'youtube' | 'spotify' | 'soundcloud';
export type KeyInfoDisplay = 'text' | 'badges';

// Même forme que la génération officielle. `Writable` exclut les colonnes générées,
// qui ne doivent jamais être écrites : le type refuse de les envoyer.
interface Table<Row extends object, Writable extends keyof Row = keyof Row> {
  Row: Row;
  Insert: Partial<Pick<Row, Writable>>;
  Update: Partial<Pick<Row, Writable>>;
  Relationships: [];
}

export type SiteSettingsRow = {
  id: number;
  site_url: string | null;
  default_title: string | null;
  default_description: string | null;
  og_image_id: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type SiteProfileRow = {
  id: number;
  name: string | null;
  roles: string[] | null;
  bio_short: string | null;
  bio_presentation: string | null;
  contact_email: string | null;
  bio_image_id: string | null;
  portrait_image_id: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type ProfileKeyInfoRow = {
  id: string;
  label: string | null;
  display: KeyInfoDisplay | null;
  items: string[] | null;
  sort_order: number | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type SocialLinksRow = {
  id: string;
  platform: string | null;
  label: string | null;
  url: string | null;
  sort_order: number | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type PagesRow = {
  slug: string;
  title: string | null;
  description: string | null;
  og_image_id: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type ImagesRow = {
  id: string;
  storage_folder: string | null;
  file_name: string | null;
  width: number | null;
  height: number | null;
  variants: number[] | null;
  format: string | null;
  alt: string | null;
  caption: string | null;
  focus: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type HeroImagesRow = {
  id: string;
  image_id: string | null;
  focus: string | null;
  sort_order: number | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type HomeCardsRow = {
  id: string;
  title: string | null;
  subtitle: string | null;
  link_label: string | null;
  link_url: string | null;
  image_id: string | null;
  sort_order: number | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type HomeSocialBlockRow = {
  id: number;
  text: string | null;
  button_label: string | null;
  social_link_id: string | null;
  background_image_id: string | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type HomeSocialFeaturesRow = {
  id: string;
  title: string | null;
  text: string | null;
  sort_order: number | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type CategoriesRow = {
  id: string;
  kind: CategoryKind | null;
  label: string | null;
  slug: string | null;
  sort_order: number | null;
  created_at: string | null;
  updated_at: string | null;
};

export type FilmsRow = {
  id: string;
  title: string | null;
  work_type: WorkType | null;
  year: number | null;
  category_id: string | null;
  /** Colonne générée : dérivée de `category_id`, à ne jamais écrire. */
  category_kind: CategoryKind | null;
  role: string | null;
  director: string | null;
  production: string | null;
  poster_image_id: string | null;
  link_url: string | null;
  sort_order: number | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type ProductionsRow = {
  id: string;
  title: string | null;
  year_label: string | null;
  year: number | null;
  category_id: string | null;
  /** Colonne générée : dérivée de `category_id`, à ne jamais écrire. */
  category_kind: CategoryKind | null;
  role: string | null;
  director: string | null;
  venue: string | null;
  company: string | null;
  poster_image_id: string | null;
  is_featured: boolean | null;
  featured_label: string | null;
  sort_order: number | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type MusicSettingsRow = {
  id: number;
  tagline: string | null;
  intro: string | null;
  hero_image_id: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type ReleasesRow = {
  id: string;
  title: string | null;
  release_type: ReleaseType | null;
  release_year: number | null;
  genre: string | null;
  cover_image_id: string | null;
  link_url: string | null;
  sort_order: number | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type VideosRow = {
  id: string;
  kind: VideoKind | null;
  title: string | null;
  platform: VideoPlatform | null;
  video_id: string | null;
  year: number | null;
  sort_order: number | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type PhotosRow = {
  id: string;
  image_id: string | null;
  category_id: string | null;
  /** Colonne générée : dérivée de `category_id`, à ne jamais écrire. */
  category_kind: CategoryKind | null;
  title: string | null;
  sort_order: number | null;
  is_published: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type MessagesRow = {
  id: string;
  name: string | null;
  email: string | null;
  message: string | null;
  is_read: boolean | null;
  is_archived: boolean | null;
  created_at: string | null;
  updated_at: string | null;
};

export type SiteStateRow = {
  id: number;
  publish_requested_at: string | null;
  last_published_at: string | null;
  /** `idle`, `requested`, `building`, `success`, `failed` — jamais `failure`. */
  last_deploy_status: string | null;
  /** Identifiant du déploiement Cloudflare, porté par la fonction `deploy-status`. */
  last_deploy_id: string | null;
  /** Instant du contenu effectivement en ligne : l'heure de la demande, par prudence. */
  published_snapshot_at: string | null;
  /** Identifiant de la publication en cours ou de la dernière (créé par l'administration). */
  publication_id: string | null;
  /** Exécution GitHub qui a signalé le début de la publication. */
  github_run_id: string | null;
  /** Dernier déploiement Cloudflare Pages signalé pour cette publication. */
  cloudflare_deployment_id: string | null;
  /** Raison du dernier échec, en clair (300 caractères au plus). */
  last_deploy_detail: string | null;
  created_at: string | null;
  updated_at: string | null;
};

type WithoutCategoryKind<Row extends { category_kind: unknown }> = Exclude<keyof Row, 'category_kind'>;

export interface Database {
  public: {
    Tables: {
      site_settings: Table<SiteSettingsRow>;
      site_profile: Table<SiteProfileRow>;
      profile_key_info: Table<ProfileKeyInfoRow>;
      social_links: Table<SocialLinksRow>;
      pages: Table<PagesRow>;
      images: Table<ImagesRow>;
      hero_images: Table<HeroImagesRow>;
      home_cards: Table<HomeCardsRow>;
      home_social_block: Table<HomeSocialBlockRow>;
      home_social_features: Table<HomeSocialFeaturesRow>;
      categories: Table<CategoriesRow>;
      films: Table<FilmsRow, WithoutCategoryKind<FilmsRow>>;
      productions: Table<ProductionsRow, WithoutCategoryKind<ProductionsRow>>;
      music_settings: Table<MusicSettingsRow>;
      releases: Table<ReleasesRow>;
      videos: Table<VideosRow>;
      photos: Table<PhotosRow, WithoutCategoryKind<PhotosRow>>;
      messages: Table<MessagesRow>;
      site_state: Table<SiteStateRow>;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      is_publisher: { Args: Record<PropertyKey, never>; Returns: boolean };
      // Réservées à la clé de service (fonctions `publish` et `deploy-status`) : jamais appelées par le site.
      claim_publication: { Args: { p_id: string }; Returns: string };
      mark_publication_dispatch_failed: { Args: { p_id: string }; Returns: boolean };
      record_deploy_callback: {
        Args: { p_nonce: string; p_id: string; p_status: string; p_run_id: string; p_deployment_id: string | null; p_finished_at: string | null; p_detail: string | null };
        Returns: string;
      };
    };
    Enums: {
      category_kind: CategoryKind;
      work_type: WorkType;
      release_type: ReleaseType;
      video_kind: VideoKind;
      video_platform: VideoPlatform;
      key_info_display: KeyInfoDisplay;
    };
  };
}
