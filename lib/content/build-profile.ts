// Construit le profil lu par les composants à partir des lignes de la base.
//
// Fonction pure : elle ne lit rien, n'écrit rien, et n'hésite pas à produire des valeurs
// vides quand une information manque. C'est `validate` qui décide ensuite si le résultat
// est publiable ; `build` échoue sur son verdict.

import type {
  HomeCard,
  HomeSocialBlock,
  KeyInfoBlock,
  Profile,
  SocialLink,
} from '@/lib/content/profile';
import type { ContentTables } from '@/lib/content/tables';

export interface BuildProfileInput {
  /** Lignes déjà restreintes au contenu publié (voir `selectPublished`). */
  tables: ContentTables;
  /** Clé logique d'une image : celle que les composants passent à `next/image`. */
  imageSrc: (imageId: string) => string;
}

interface Ordered {
  sort_order: number | null;
}

function ordered<T extends Ordered>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

const RELEASE_LABELS: Record<string, string> = { album: 'Album', ep: 'EP', single: 'Single', live: 'Live' };

export function buildProfile({ tables, imageSrc }: BuildProfileInput): Profile {
  const images = new Map(tables.images.map((row) => [row.id, row]));
  const categories = new Map(tables.categories.map((row) => [row.id, row]));

  const image = (id: string | null | undefined): string => (id ? imageSrc(id) : '');
  const altOf = (id: string | null | undefined, fallback: string): string =>
    id ? images.get(id)?.alt || fallback : fallback;
  const categoryLabel = (id: string | null | undefined): string => (id ? categories.get(id)?.label ?? '' : '');
  const yearOf = (value: number | null): string => (value === null ? '' : String(value));

  const settings = tables.site_settings[0];
  const identity = tables.site_profile[0];
  const musicSettings = tables.music_settings[0];
  const name = identity?.name ?? '';

  const socialLinks: (SocialLink & { id: string | null })[] = ordered(tables.social_links).map((row) => ({
    id: row.id,
    platform: row.platform ?? '',
    url: row.url ?? '',
    handle: row.label ?? '',
  }));

  // Les lignes d'un même intitulé placées côte à côte forment un seul bloc à l'affichage : la
  // ligne « texte » apporte la phrase, la ligne « badges » ses badges. C'est ce qui restitue à
  // l'identique un bloc qui a les deux, la base n'acceptant qu'un élément par ligne « texte ».
  const keyInfoBlocks: KeyInfoBlock[] = [];
  for (const row of ordered(tables.profile_key_info)) {
    const previous = keyInfoBlocks.at(-1);
    if (!previous || previous.label !== (row.label ?? '')) {
      keyInfoBlocks.push({
        label: row.label ?? '',
        text: row.display === 'text' ? row.items?.[0] ?? '' : null,
        badges: row.display === 'text' ? [] : row.items ?? [],
      });
      continue;
    }
    if (row.display === 'text' && previous.text === null) previous.text = row.items?.[0] ?? '';
    if (row.display === 'badges' && previous.badges.length === 0) previous.badges = row.items ?? [];
  }

  const cards: HomeCard[] = ordered(tables.home_cards).map((row) => ({
    title: row.title ?? '',
    subtitle: row.subtitle ?? '',
    linkLabel: row.link_label ?? '',
    linkUrl: row.link_url ?? '',
    image: image(row.image_id),
  }));

  const socialBlock = tables.home_social_block[0];
  const social: HomeSocialBlock | null = socialBlock
    ? {
        text: socialBlock.text ?? '',
        buttonLabel: socialBlock.button_label ?? '',
        socialPlatform: socialLinks.find((link) => link.id === socialBlock.social_link_id)?.platform ?? '',
        background: image(socialBlock.background_image_id),
        features: ordered(tables.home_social_features).map((row) => ({
          title: row.title ?? '',
          text: row.text ?? '',
        })),
      }
    : null;

  const productions = ordered(tables.productions);
  const showreel = ordered(tables.videos).find((row) => row.kind === 'showreel');

  return {
    name,
    roles: identity?.roles ?? [],
    heroImages: ordered(tables.hero_images).map((row) => ({
      src: image(row.image_id),
      alt: altOf(row.image_id, name),
      focus: row.focus || images.get(row.image_id ?? '')?.focus || '50% 50%',
    })),
    bio: {
      short: identity?.bio_short ?? '',
      presentation: identity?.bio_presentation ?? '',
    },
    bioImage: image(identity?.bio_image_id),
    portraitImage: image(identity?.portrait_image_id),
    keyInfoBlocks,
    contact: {
      email: identity?.contact_email ?? '',
      socials: socialLinks.map(({ id: _id, ...link }) => link),
    },
    cinema: {
      showreel: {
        title: showreel?.title ?? '',
        videoId: showreel?.video_id ?? '',
        platform: showreel?.platform === 'youtube' ? 'youtube' : 'vimeo',
      },
      filmography: ordered(tables.films).map((row, index) => ({
        id: index + 1,
        title: row.title ?? '',
        year: yearOf(row.year),
        role: row.role ?? '',
        director: row.director ?? '',
        type: row.work_type === 'serie' ? 'serie' : 'film',
        category: categoryLabel(row.category_id),
        production: row.production ?? '',
        image: image(row.poster_image_id),
      })),
    },
    theatre: {
      highlights: productions
        .filter((row) => row.is_featured === true)
        .map((row, index) => ({
          id: index + 1,
          title: row.title ?? '',
          period: row.featured_label ?? '',
          role: row.role ?? '',
          director: row.director ?? '',
          venue: row.venue ?? '',
          company: row.company ?? '',
          image: image(row.poster_image_id),
        })),
      productions: productions.map((row, index) => ({
        id: index + 1,
        title: row.title ?? '',
        year: row.year_label || yearOf(row.year),
        role: row.role ?? '',
        director: row.director ?? '',
        venue: row.venue ?? '',
        company: row.company ?? '',
        type: categoryLabel(row.category_id),
      })),
    },
    music: {
      tagline: musicSettings?.tagline ?? '',
      intro: musicSettings?.intro ?? '',
      image: image(musicSettings?.hero_image_id),
      discography: ordered(tables.releases).map((row, index) => ({
        id: index + 1,
        title: row.title ?? '',
        type: RELEASE_LABELS[row.release_type ?? ''] ?? '',
        date: yearOf(row.release_year),
        genre: row.genre ?? '',
      })),
      videos: ordered(tables.videos)
        .filter((row) => row.kind === 'clip')
        .map((row, index) => ({
          id: index + 1,
          title: row.title ?? '',
          videoId: row.video_id ?? '',
          date: yearOf(row.year),
          platform: row.platform === 'vimeo' ? 'vimeo' : 'youtube',
        })),
    },
    photos: ordered(tables.photos).map((row, index) => ({
      id: index + 1,
      url: image(row.image_id),
      category: categoryLabel(row.category_id),
      title: row.title ?? '',
    })),
    home: { cards, social },
    siteUrl: settings?.site_url ?? '',
    seo: {
      // Titre par défaut : nom et métiers, comme sur le site statique.
      defaultTitle: settings?.default_title || [name, (identity?.roles ?? []).join(' & ')].filter(Boolean).join(' — '),
      defaultDescription: settings?.default_description ?? '',
      ogImage: image(settings?.og_image_id),
      pages: tables.pages.map((row) => ({ slug: row.slug, title: row.title ?? '', description: row.description ?? '' })),
    },
  };
}
