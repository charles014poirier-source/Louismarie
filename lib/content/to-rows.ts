// Sens inverse du mapping : le profil statique (`data/profile.ts`) exprimé comme des lignes
// de la base. C'est ce que `scripts/migrate-content.ts` envoie vers Supabase, et ce qui sert
// de jeu d'essai au mapping dans les tests (aller-retour profil → lignes → profil).

import { categoryIdFor, imageIdFor, normalizeTitle, socialIdFor, slugify, stableUuid, startYear } from '@/lib/content/ids';
import type { Profile } from '@/lib/content/profile';
import { imageStorageFolder } from '@/lib/content/storage';
import type { ContentRows } from '@/lib/content/tables';
import type { CategoryKind, ReleaseType, VideoPlatform } from '@/types/supabase.generated';

export interface ImageSource {
  /** Clé logique utilisée par les composants : chemin `/images/...` ou adresse distante. */
  src: string;
  /** Dossier de l'image dans le bucket ; null si ce n'est pas un fichier local. */
  storageFolder: string | null;
  /** Fichier local, relatif à `assets/images/`. */
  file: string | null;
  alt: string;
  caption: string | null;
  focus: string | null;
}

/** Chemin d'un original local pour une clé `/images/...`, sinon null (image distante). */
export function localFile(src: string): string | null {
  return src.startsWith('/images/') ? src.slice('/images/'.length) : null;
}

/**
 * Dossier d'une image dans le bucket, stable d'une exécution à l'autre pour que la migration
 * soit rejouable. La base impose `images/<identifiant de la ligne>` ; null pour une image distante.
 */
export function storageFolderFor(src: string): string | null {
  return localFile(src) ? imageStorageFolder(imageIdFor(src)) : null;
}

/** Toutes les images que le contenu cite, sans doublon, dans l'ordre de lecture. */
export function collectImages(profile: Profile): ImageSource[] {
  const bySrc = new Map<string, ImageSource>();
  const add = (src: string, detail: { alt?: string; caption?: string | null; focus?: string | null } = {}) => {
    if (!src || bySrc.has(src)) return;
    bySrc.set(src, {
      src,
      storageFolder: storageFolderFor(src),
      file: localFile(src),
      alt: detail.alt ?? '',
      caption: detail.caption ?? null,
      focus: detail.focus ?? null,
    });
  };

  for (const hero of profile.heroImages) add(hero.src, { alt: hero.alt, focus: hero.focus });
  add(profile.bioImage, { alt: profile.name });
  add(profile.portraitImage, { alt: profile.name });
  for (const card of profile.home.cards) add(card.image, { alt: card.title });
  if (profile.home.social) add(profile.home.social.background);
  for (const film of profile.cinema.filmography) {
    if (film.image) add(film.image, { alt: `Affiche : ${film.title}`, caption: film.title });
  }
  for (const highlight of profile.theatre.highlights) {
    add(highlight.image, { alt: `Affiche : ${highlight.title}`, caption: highlight.title });
  }
  add(profile.music.image);
  for (const photo of profile.photos) add(photo.url, { alt: photo.title, caption: photo.title });
  add(profile.seo.ogImage, { alt: profile.name });

  return [...bySrc.values()];
}

/**
 * Lignes déjà présentes dans la base, vers lesquelles rediriger les références (une catégorie
 * créée à la main porte un autre identifiant que le nôtre). Sans ces fonctions, chaque
 * référence reçoit un identifiant déterministe : la base ne génère pas les identifiants, la
 * migration doit les choisir, et elle les choisit reproductibles pour rester rejouable.
 */
export interface RowReferences {
  /** Identifiant de l'image pour une clé logique ; null si l'image n'est pas un fichier local. */
  imageId?: (src: string) => string | null;
  categoryId?: (kind: CategoryKind, label: string) => string | null;
  socialId?: (platform: string) => string | null;
}

const RELEASE_TYPES: Record<string, ReleaseType> = { Album: 'album', EP: 'ep', Single: 'single', Live: 'live' };
const SHOWREEL_PLATFORMS: VideoPlatform[] = ['vimeo', 'youtube'];

const text = (value: string): string | null => value.trim() || null;

export function profileToRows(profile: Profile, refs: RowReferences = {}): { rows: ContentRows; warnings: string[] } {
  const warnings: string[] = [];

  const imageRef = (src: string, context: string): string | null => {
    if (!src) return null;
    const id = refs.imageId?.(src) ?? (storageFolderFor(src) ? imageIdFor(src) : null);
    if (!id) warnings.push(`${context} : « ${src} » n'est pas un fichier local ; l'image reste à fournir.`);
    return id;
  };

  // Catégories citées, par type et dans leur ordre d'apparition.
  const categoryLabels = new Map<CategoryKind, string[]>();
  const categoryRef = (kind: CategoryKind, label: string): string | null => {
    if (!label) return null;
    const labels = categoryLabels.get(kind) ?? [];
    if (!labels.includes(label)) labels.push(label);
    categoryLabels.set(kind, labels);
    return refs.categoryId?.(kind, label) ?? categoryIdFor(kind, label);
  };
  const socialRef = (platform: string): string | null => (platform ? (refs.socialId?.(platform) ?? socialIdFor(platform)) : null);

  // À l'affiche : ce sont des productions marquées comme telles, retrouvées par leur titre.
  const highlightsByTitle = new Map(profile.theatre.highlights.map((row) => [normalizeTitle(row.title), row]));
  const unmatchedHighlights = new Set(highlightsByTitle.keys());
  const productions = profile.theatre.productions.map((production, index) => {
    const key = normalizeTitle(production.title);
    const highlight = highlightsByTitle.get(key);
    if (highlight) unmatchedHighlights.delete(key);
    return {
      id: stableUuid(`productions:${index}`),
      title: production.title,
      year_label: production.year || null,
      year: startYear(production.year),
      category_id: categoryRef('theatre', production.type),
      role: text(production.role),
      director: text(production.director),
      venue: text(production.venue),
      company: text(production.company),
      poster_image_id: highlight?.image ? imageRef(highlight.image, `À l'affiche « ${highlight.title} »`) : null,
      is_featured: Boolean(highlight),
      featured_label: highlight?.period || null,
      sort_order: index,
      is_published: true,
    };
  });
  for (const key of unmatchedHighlights) {
    warnings.push(`À l'affiche « ${highlightsByTitle.get(key)?.title} » : aucune production du même titre.`);
  }

  const rows: ContentRows = {
    site_settings: [
      {
        id: 1,
        site_url: profile.siteUrl,
        default_title: profile.seo.defaultTitle,
        default_description: profile.seo.defaultDescription,
        og_image_id: imageRef(profile.seo.ogImage, 'Image de partage'),
      },
    ],
    site_profile: [
      {
        id: 1,
        name: profile.name,
        roles: profile.roles,
        bio_short: profile.bio.short,
        bio_presentation: profile.bio.presentation,
        contact_email: profile.contact.email,
        bio_image_id: imageRef(profile.bioImage, 'Photo de la biographie'),
        portrait_image_id: imageRef(profile.portraitImage, 'Portrait de la page Infos'),
      },
    ],
    // La base n'accepte qu'un seul élément dans une ligne de type « texte » : un bloc qui a
    // une phrase et des badges devient deux lignes de même intitulé, placées côte à côte.
    profile_key_info: profile.keyInfoBlocks.flatMap((block, index) => {
      const text = block.text !== null ? [{ id: stableUuid(`profile_key_info:${block.label}:text`), label: block.label, display: 'text' as const, items: [block.text], sort_order: index * 2, is_published: true }] : [];
      const badges = block.badges.length > 0 ? [{ id: stableUuid(`profile_key_info:${block.label}:badges`), label: block.label, display: 'badges' as const, items: block.badges, sort_order: index * 2 + 1, is_published: true }] : [];
      return [...text, ...badges];
    }),
    social_links: profile.contact.socials.map((social, index) => ({
      id: socialIdFor(social.platform),
      platform: social.platform,
      label: social.handle,
      url: social.url,
      sort_order: index,
      is_published: true,
    })),
    pages: profile.seo.pages.map((page) => ({ slug: page.slug, title: page.title, description: page.description, og_image_id: null })),
    hero_images: profile.heroImages.map((hero, index) => ({
      id: stableUuid(`hero_images:${index}`),
      image_id: imageRef(hero.src, `Portrait d'accueil « ${hero.alt} »`),
      focus: hero.focus,
      sort_order: index,
      is_published: true,
    })),
    home_cards: profile.home.cards.map((card, index) => ({
      id: stableUuid(`home_cards:${index}`),
      title: card.title,
      subtitle: card.subtitle,
      link_label: card.linkLabel,
      link_url: card.linkUrl,
      image_id: imageRef(card.image, `Carte « ${card.title} »`),
      sort_order: index,
      is_published: true,
    })),
    home_social_block: profile.home.social
      ? [
          {
            id: 1,
            text: profile.home.social.text,
            button_label: profile.home.social.buttonLabel,
            social_link_id: socialRef(profile.home.social.socialPlatform),
            background_image_id: imageRef(profile.home.social.background, 'Fond du bloc Facebook'),
            is_published: true,
          },
        ]
      : [],
    home_social_features: (profile.home.social?.features ?? []).map((feature, index) => ({
      id: stableUuid(`home_social_features:${index}`),
      title: feature.title,
      text: feature.text,
      sort_order: index,
      is_published: true,
    })),
    // Renseignées après la construction : les catégories sont découvertes au fil des lignes.
    categories: [],
    films: profile.cinema.filmography.map((film, index) => ({
      id: stableUuid(`films:${index}`),
      title: film.title,
      work_type: film.type,
      year: startYear(film.year),
      category_id: categoryRef('film', film.category),
      role: text(film.role),
      director: text(film.director),
      production: text(film.production),
      poster_image_id: film.image ? imageRef(film.image, `Affiche « ${film.title} »`) : null,
      link_url: null,
      sort_order: index,
      is_published: true,
    })),
    productions,
    music_settings: [
      {
        id: 1,
        tagline: profile.music.tagline,
        intro: profile.music.intro,
        hero_image_id: imageRef(profile.music.image, "Image d'entête de la page Musique"),
      },
    ],
    releases: profile.music.discography.map((release, index) => ({
      id: stableUuid(`releases:${index}`),
      title: release.title,
      release_type: RELEASE_TYPES[release.type] ?? null,
      release_year: startYear(release.date),
      genre: text(release.genre),
      cover_image_id: null,
      link_url: null,
      sort_order: index,
      is_published: true,
    })),
    videos: [
      {
        id: stableUuid('videos:0'),
        kind: 'showreel',
        title: profile.cinema.showreel.title,
        platform: SHOWREEL_PLATFORMS.includes(profile.cinema.showreel.platform) ? profile.cinema.showreel.platform : 'vimeo',
        video_id: profile.cinema.showreel.videoId,
        year: null,
        sort_order: 0,
        is_published: true,
      },
      ...profile.music.videos.map((video, index) => ({
        id: stableUuid(`videos:${index + 1}`),
        kind: 'clip' as const,
        title: video.title,
        platform: video.platform,
        video_id: video.videoId,
        year: startYear(video.date),
        sort_order: index,
        is_published: true,
      })),
    ],
    photos: profile.photos.map((photo, index) => ({
      id: stableUuid(`photos:${index}`),
      image_id: imageRef(photo.url, `Photo « ${photo.title} »`),
      category_id: categoryRef('photo', photo.category),
      title: photo.title,
      sort_order: index,
      is_published: true,
    })),
  };

  // Les catégories sont rassemblées au fil de la construction des lignes.
  rows.categories = [...categoryLabels].flatMap(([kind, labels]) =>
    labels.map((label, index) => ({ id: categoryIdFor(kind, label), kind, label, slug: slugify(label), sort_order: index })),
  );

  return { rows, warnings };
}
