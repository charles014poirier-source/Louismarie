// Le contenu statique exprimé en lignes de la base, avec des identifiants reproductibles.
//
// Sert à l'aperçu local du mode Supabase (`scripts/snapshot-from-static.ts`) et aux tests du
// mapping : profil → lignes → profil doit redonner le contenu initial.
import manifest from '@/data/image-manifest.json';
import { imageIdFor } from '@/lib/content/ids';
import { DEFAULT_FOCUS } from '@/lib/content/storage';
import type { Profile } from '@/lib/content/profile';
import { PRIMARY_KEY, type ContentTables, type TableName } from '@/lib/content/tables';
import { collectImages, profileToRows } from '@/lib/content/to-rows';

const STAMP = '2026-01-01T00:00:00+00:00';

export interface StaticImageFile {
  id: string;
  /** Préfixe des variantes du pipeline statique : `${base}-${largeur}.webp`. */
  base: string;
  widths: number[];
  width: number;
  height: number;
}

export interface StaticTables {
  tables: ContentTables;
  imageFiles: StaticImageFile[];
  notes: string[];
}

const stamp = <T extends object>(row: T) => ({ ...row, created_at: STAMP, updated_at: STAMP });

// L'identifiant d'une image est choisi avant son insertion : la base impose son dossier.
export { imageIdFor };

const ROW_TABLES = [
  'profile_key_info',
  'hero_images',
  'home_cards',
  'home_social_features',
  'categories',
  'films',
  'productions',
  'releases',
  'videos',
  'photos',
] as const;

export function staticTables(value: Profile): StaticTables {
  const notes: string[] = [];
  const { rows, warnings } = profileToRows(value);
  notes.push(...warnings);

  const tables = {} as Record<TableName, unknown[]>;
  for (const table of Object.keys(PRIMARY_KEY) as TableName[]) tables[table] = [];

  tables.site_settings = rows.site_settings.map(stamp);
  tables.site_profile = rows.site_profile.map(stamp);
  tables.music_settings = rows.music_settings.map(stamp);
  tables.home_social_block = rows.home_social_block.map(stamp);
  tables.pages = rows.pages.map(stamp);
  tables.social_links = rows.social_links.map(stamp);
  // Colonnes générées : la base les calcule toujours, les lignes simulées aussi.
  const generatedKind = { films: 'film', productions: 'theatre', photos: 'photo' } as const;
  for (const table of ROW_TABLES) {
    tables[table] = rows[table].map((row) => ({
      ...(table in generatedKind ? { category_kind: generatedKind[table as keyof typeof generatedKind] } : {}),
      ...stamp(row),
    }));
  }

  // Images locales : les mêmes variantes que le pipeline statique, jusqu'à la largeur d'origine
  // (la base les accepte toutes jusqu'à 8192 px, sans jamais d'agrandissement).
  const staticManifest = manifest as Record<string, { base: string; width: number; height: number; widths: number[] }>;
  const imageFiles: StaticImageFile[] = [];
  for (const source of collectImages(value)) {
    const info = source.storageFolder ? staticManifest[source.src] : undefined;
    if (!source.storageFolder || !info) {
      notes.push(`${source.src} : image distante ou absente du pipeline statique, elle ne peut pas venir de la médiathèque.`);
      continue;
    }
    const id = imageIdFor(source.src);
    const widths = [...info.widths].sort((a, b) => a - b);
    if (widths.length === 0) {
      notes.push(`${source.src} : aucune variante produite par le pipeline statique (${info.width} px d'origine).`);
      continue;
    }
    // Dimensions de la plus grande variante, comme la médiathèque les déclare.
    const width = widths.at(-1)!;
    const height = Math.round((info.height * width) / info.width);
    tables.images.push(
      stamp({
        id,
        storage_folder: source.storageFolder,
        file_name: source.file,
        width,
        height,
        variants: widths,
        format: 'webp',
        alt: source.alt,
        caption: source.caption,
        focus: source.focus ?? DEFAULT_FOCUS,
      }),
    );
    imageFiles.push({ id, base: info.base, widths, width, height });
  }

  return { tables: tables as unknown as ContentTables, imageFiles, notes };
}

/**
 * Pour le seul aperçu local : rend au site ce que la base ne peut pas encore fournir.
 * Aujourd'hui, la carte Théâtre n'a pas d'image en base (photo de banque distante).
 */
export function withStaticFallbacks(rebuilt: Profile, source: Profile): Profile {
  return {
    ...rebuilt,
    home: {
      ...rebuilt.home,
      cards: rebuilt.home.cards.map((card, index) => (card.image ? card : { ...card, image: source.home.cards[index]?.image ?? '' })),
    },
  };
}
