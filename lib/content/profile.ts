// Forme de contenu lue par les composants du site public.
//
// C'est la forme du fichier statique `data/profile.ts` et, à l'identique, celle de l'instantané
// écrit au build depuis Supabase (`scripts/fetch-content.ts`). Les composants ne changent pas
// d'une source à l'autre.

export interface HeroImage {
  src: string;
  alt: string;
  /** Position de recadrage CSS (`object-position`) : elle garde le sujet dans le cadre. */
  focus: string;
}

/** Bloc « Informations clés » de l'accueil : une phrase, des badges, ou les deux. */
export interface KeyInfoBlock {
  label: string;
  text: string | null;
  badges: string[];
}

export interface SocialLink {
  platform: string;
  url: string;
  handle: string;
}

export interface Film {
  id: number;
  title: string;
  year: string;
  role: string;
  director: string;
  type: 'film' | 'serie';
  category: string;
  production: string;
  image: string;
}

export interface TheatreHighlight {
  id: number;
  title: string;
  period: string;
  role: string;
  director: string;
  venue: string;
  company: string;
  image: string;
}

export interface TheatreProduction {
  id: number;
  title: string;
  year: string;
  role: string;
  director: string;
  venue: string;
  company: string;
  type: string;
}

export interface Release {
  id: number;
  title: string;
  type: string;
  date: string;
  genre: string;
}

export interface Video {
  id: number;
  title: string;
  videoId: string;
  date: string;
  platform: 'vimeo' | 'youtube';
}

export interface Photo {
  id: number;
  url: string;
  category: string;
  title: string;
}

export interface HomeCard {
  title: string;
  subtitle: string;
  linkLabel: string;
  linkUrl: string;
  image: string;
}

export interface HomeSocialFeature {
  title: string;
  text: string;
}

export interface HomeSocialBlock {
  text: string;
  buttonLabel: string;
  /** Plateforme du réseau mis en avant : son nom sert de titre, son adresse de lien. */
  socialPlatform: string;
  background: string;
  features: HomeSocialFeature[];
}

export interface SeoPage {
  slug: string;
  title: string;
  description: string;
}

export interface Profile {
  name: string;
  roles: string[];
  heroImages: HeroImage[];
  bio: {
    short: string;
    presentation: string;
  };
  /** Photo de la biographie, sur l'accueil. */
  bioImage: string;
  /** Photo ronde de la page Infos. */
  portraitImage: string;
  keyInfoBlocks: KeyInfoBlock[];
  contact: {
    email: string;
    socials: SocialLink[];
  };
  cinema: {
    showreel: { title: string; videoId: string; platform: 'vimeo' | 'youtube' };
    filmography: Film[];
  };
  theatre: {
    highlights: TheatreHighlight[];
    productions: TheatreProduction[];
  };
  music: {
    tagline: string;
    intro: string;
    image: string;
    discography: Release[];
    videos: Video[];
  };
  photos: Photo[];
  home: {
    cards: HomeCard[];
    social: HomeSocialBlock | null;
  };
  siteUrl: string;
  seo: {
    defaultTitle: string;
    defaultDescription: string;
    /** Image de partage (Open Graph), recadrée en 1200 × 630 au build. */
    ogImage: string;
    pages: SeoPage[];
  };
}
