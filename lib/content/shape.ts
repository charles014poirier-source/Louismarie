// Validation de la forme finale consommée par les composants (`Profile`).
//
// Utilisée à deux extrémités : au build, sur l'instantané tiré de Supabase ; dans les tests,
// sur le fichier statique, pour garantir que la même forme sert les deux sources.
import { z } from 'zod';
import type { Profile } from '@/lib/content/profile';

const nonEmpty = z.string().min(1);
const text = z.string();
const id = z.number().int();

const image = z.object({ src: nonEmpty, alt: text, focus: text });
const keyInfoBlock = z.object({ label: nonEmpty, text: text.nullable(), badges: z.array(text) });
const socialLink = z.object({ platform: nonEmpty, url: nonEmpty, handle: text });

export const profileSchema = z.object({
  name: nonEmpty,
  roles: z.array(nonEmpty).min(1),
  heroImages: z.array(image).min(1),
  bio: z.object({ short: text, presentation: text }),
  bioImage: nonEmpty,
  portraitImage: nonEmpty,
  keyInfoBlocks: z.array(keyInfoBlock),
  contact: z.object({ email: nonEmpty, socials: z.array(socialLink) }),
  cinema: z.object({
    showreel: z.object({ title: nonEmpty, videoId: nonEmpty, platform: z.enum(['vimeo', 'youtube']) }),
    filmography: z
      .array(
        z.object({
          id,
          title: nonEmpty,
          year: text,
          role: text,
          director: text,
          type: z.enum(['film', 'serie']),
          category: text,
          production: text,
          image: text,
        }),
      )
      .min(1),
  }),
  theatre: z.object({
    highlights: z.array(z.object({ id, title: nonEmpty, period: text, role: text, director: text, venue: text, company: text, image: nonEmpty })),
    productions: z
      .array(z.object({ id, title: nonEmpty, year: text, role: text, director: text, venue: text, company: text, type: text }))
      .min(1),
  }),
  music: z.object({
    tagline: text,
    intro: text,
    image: nonEmpty,
    discography: z.array(z.object({ id, title: nonEmpty, type: text, date: text, genre: text })),
    videos: z.array(z.object({ id, title: nonEmpty, videoId: nonEmpty, date: text, platform: z.enum(['vimeo', 'youtube']) })),
  }),
  photos: z.array(z.object({ id, url: nonEmpty, category: text, title: text })).min(1),
  home: z.object({
    cards: z
      .array(z.object({ title: nonEmpty, subtitle: text, linkLabel: text, linkUrl: nonEmpty, image: nonEmpty }))
      .min(1),
    social: z
      .object({
        text: text,
        buttonLabel: text,
        socialPlatform: nonEmpty,
        background: nonEmpty,
        features: z.array(z.object({ title: nonEmpty, text: text })),
      })
      .nullable(),
  }),
  siteUrl: nonEmpty,
  seo: z.object({
    defaultTitle: nonEmpty,
    defaultDescription: text,
    ogImage: nonEmpty,
    pages: z.array(z.object({ slug: nonEmpty, title: text, description: text })),
  }),
}) satisfies z.ZodType<Profile>;

/** Valide un profil sans lever d'exception : les écarts sont retournés sous forme de texte. */
export function checkProfile(value: unknown): { profile: Profile | null; problems: string[] } {
  const result = profileSchema.safeParse(value);
  if (result.success) return { profile: result.data as Profile, problems: [] };
  return {
    profile: null,
    problems: result.error.issues.map((issue) => {
      // Clés du champ en cause, reliées par des points (ex. « seo.pages.0.title »).
      const { path: keys, message } = issue;
      return `${keys.join('.') || '(racine)'} : ${message}`;
    }),
  };
}
