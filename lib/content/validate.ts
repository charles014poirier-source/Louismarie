// Contrôle de complétude du contenu destiné au site public.
//
// Toute erreur renvoyée ici fait échouer le build : une récupération incomplète ne doit
// jamais remplacer le dernier déploiement qui fonctionne.

import { PRIMARY_KEY, type ContentTable, type ContentTables } from '@/lib/content/tables';
import { referencedImageIds } from '@/lib/content/public-subset';

export interface ValidationOptions {
  /** Tables que le client peut légitimement vider sans bloquer la publication. */
  mayBeEmpty?: Partial<Record<ContentTable, true>>;
}

export interface ValidationResult {
  /** Bloquants. */
  errors: string[];
  /** Anomalies tolérées, à montrer à l'écran comme à signaler dans le journal du build. */
  warnings: string[];
}

const SUPPORTED_VIDEO_PLATFORMS = new Set(['vimeo', 'youtube']);
const FOCUS_PATTERN = /^\d{1,3}% \d{1,3}%$/;
const KNOWN_PAGES = ['/', '/cinema', '/theatre', '/musique', '/photos', '/infos'];

function isHttps(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function isInternalOrHttps(value: string): boolean {
  return value.startsWith('/') || isHttps(value);
}

export function validatePublicContent(tables: ContentTables, options: ValidationOptions = {}): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const mayBeEmpty = options.mayBeEmpty ?? {};

  const singleton = (name: 'site_settings' | 'site_profile' | 'music_settings', label: string) => {
    if (tables[name].length === 0) errors.push(`${label} : ligne unique absente (${name}).`);
    if (tables[name].length > 1) warnings.push(`${label} : ${tables[name].length} lignes au lieu d'une (${name}).`);
  };
  singleton('site_settings', 'Réglages du site');
  singleton('site_profile', 'Profil');
  singleton('music_settings', 'Page Musique');

  // Tables qui doivent contenir au moins une ligne publiée.
  const required: { table: ContentTable; label: string }[] = [
    { table: 'hero_images', label: "Portraits d'accueil" },
    { table: 'photos', label: 'Photos de la galerie' },
    { table: 'films', label: 'Films et séries' },
    { table: 'productions', label: 'Productions de théâtre' },
    { table: 'home_cards', label: "Cartes de l'accueil" },
  ];
  for (const { table, label } of required) {
    if (tables[table].length === 0 && !mayBeEmpty[table]) {
      errors.push(`${label} : aucune ligne publiée (${table}).`);
    }
  }

  // Intégrité des images.
  const images = new Map(tables.images.map((row) => [row.id, row]));
  const referenced = referencedImageIds(tables);
  const largestWidth = new Map<string, number>();
  for (const id of referenced) {
    const row = images.get(id);
    if (!row) {
      errors.push(`Images : une ligne publiée référence une image inexistante (${id}).`);
      continue;
    }
    if (!row.storage_folder) errors.push(`Images : dossier de stockage manquant pour ${row.file_name ?? id}.`);
    const variants = [...(row.variants ?? [])].filter((width) => Number.isInteger(width) && width > 0).sort((a, b) => a - b);
    if (variants.length === 0) errors.push(`Images : aucune variante déclarée pour ${row.file_name ?? id}.`);
    if (!row.width || !row.height) errors.push(`Images : dimensions manquantes pour ${row.file_name ?? id}.`);
    largestWidth.set(id, variants[variants.length - 1] ?? 0);
  }
  for (const [id, row] of images) {
    if (!referenced.has(id)) continue;
    if (row.focus && !FOCUS_PATTERN.test(row.focus)) warnings.push(`Images : point de recadrage inattendu « ${row.focus} » pour ${row.file_name ?? id}.`);
  }

  // Catégories.
  const categories = new Map(tables.categories.map((row) => [row.id, row]));
  const categoryOk = (id: string | null | undefined, kind: string, context: string): boolean => {
    if (!id) {
      warnings.push(`${context} : aucune catégorie.`);
      return true;
    }
    const category = categories.get(id);
    if (!category) {
      errors.push(`${context} : catégorie inexistante (${id}).`);
      return false;
    }
    if (category.kind !== kind) {
      errors.push(`${context} : catégorie « ${category.label} » de type ${category.kind} au lieu de ${kind}.`);
      return false;
    }
    return true;
  };

  // Identité et coordonnées.
  const profile = tables.site_profile[0];
  if (profile) {
    if (!profile.name?.trim()) errors.push('Profil : nom manquant.');
    if (!profile.roles || profile.roles.length === 0) errors.push('Profil : aucun métier renseigné.');
    if (!profile.contact_email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.contact_email)) errors.push('Profil : adresse e-mail de contact invalide.');
    if (!profile.bio_image_id) errors.push('Profil : photo de la biographie manquante.');
    if (!profile.portrait_image_id) errors.push('Profil : portrait de la page Infos manquant.');
  }

  // Réglages et référencement.
  const settings = tables.site_settings[0];
  if (settings) {
    if (!settings.site_url || !isHttps(settings.site_url)) errors.push('Réglages : adresse du site invalide (https requis).');
    if (!settings.default_title?.trim()) warnings.push('Réglages : titre par défaut manquant, le nom et les métiers serviront de titre.');
    if (!settings.og_image_id) errors.push('Réglages : image de partage manquante.');
  }
  const slugs = new Set(tables.pages.map((row) => row.slug));
  for (const slug of KNOWN_PAGES) {
    if (!slugs.has(slug)) warnings.push(`Référencement : aucune ligne pour la page ${slug}, les valeurs par défaut s'appliquent.`);
  }

  // Vidéos.
  const showreels = tables.videos.filter((row) => row.kind === 'showreel');
  if (showreels.length !== 1) errors.push(`Bande démo : ${showreels.length} bande démo publiée(s) au lieu d'une.`);
  for (const video of tables.videos) {
    const label = video.kind === 'showreel' ? `Bande démo « ${video.title ?? '?'} »` : `Clip « ${video.title ?? '?'} »`;
    if (!video.title?.trim()) errors.push(`${label} : titre manquant.`);
    if (!video.video_id?.trim()) errors.push(`${label} : identifiant de vidéo manquant.`);
    if (!video.platform || !SUPPORTED_VIDEO_PLATFORMS.has(video.platform)) errors.push(`${label} : plateforme non prise en charge (${video.platform ?? 'aucune'}).`);
    if (video.kind === 'clip' && video.year === null) warnings.push(`${label} : année manquante.`);
  }

  // Bandeau d'accueil. Les lignes sont numérotées dans leur ordre d'affichage : la base les
  // renvoie dans un ordre quelconque.
  const heroes = [...tables.hero_images].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  for (const [index, hero] of heroes.entries()) {
    if (!hero.image_id) errors.push(`Portraits d'accueil : image manquante sur la ligne ${index + 1}.`);
    else if ((largestWidth.get(hero.image_id) ?? 0) < 960) warnings.push(`Portraits d'accueil : image de moins de 960 px de large sur la ligne ${index + 1}.`);
  }

  // Réseaux et bloc mis en avant.
  for (const link of tables.social_links) {
    if (!link.platform?.trim()) errors.push('Réseaux sociaux : plateforme manquante sur une ligne.');
    if (!link.url || !isHttps(link.url)) errors.push(`Réseau social « ${link.platform ?? '?'} » : adresse invalide (https requis).`);
  }
  const block = tables.home_social_block[0];
  if (tables.home_social_block.length > 1) warnings.push(`Bloc Facebook : ${tables.home_social_block.length} lignes au lieu d'une.`);
  if (block) {
    if (!block.social_link_id || !tables.social_links.some((link) => link.id === block.social_link_id)) {
      errors.push('Bloc Facebook : le réseau social mis en avant est absent ou non publié.');
    }
    if (!block.background_image_id) errors.push('Bloc Facebook : image de fond manquante.');
    if (tables.home_social_features.length === 0) warnings.push('Bloc Facebook : aucun encart publié.');
  }

  // Cartes de l'accueil.
  for (const [index, card] of tables.home_cards.entries()) {
    const label = `Carte « ${card.title ?? index + 1} »`;
    if (!card.title?.trim()) errors.push(`Carte de l'accueil ${index + 1} : titre manquant.`);
    if (!card.image_id) errors.push(`${label} : image manquante.`);
    else if ((largestWidth.get(card.image_id) ?? 0) < 640) warnings.push(`${label} : image de moins de 640 px de large.`);
    if (!card.link_url || !isInternalOrHttps(card.link_url)) errors.push(`${label} : lien invalide.`);
  }

  // Œuvres.
  for (const [index, film] of tables.films.entries()) {
    const label = film.title?.trim() ? `Film « ${film.title.trim()} »` : `Film ${index + 1}`;
    if (!film.title?.trim()) errors.push(`Films : titre manquant sur la ligne ${index + 1}.`);
    if (!film.work_type) errors.push(`${label} : type (film ou série) manquant.`);
    if (film.year === null || film.year < 1900 || film.year > 2100) warnings.push(`${label} : année absente ou inhabituelle.`);
    categoryOk(film.category_id, 'film', label);
  }
  for (const [index, production] of tables.productions.entries()) {
    const label = production.title?.trim() ? `Production « ${production.title.trim()} »` : `Production ${index + 1}`;
    if (!production.title?.trim()) errors.push(`Théâtre : titre manquant sur la ligne ${index + 1}.`);
    if (!production.year_label && production.year === null) warnings.push(`${label} : année manquante.`);
    categoryOk(production.category_id, 'theatre', label);
    if (production.is_featured === true) {
      if (!production.featured_label?.trim()) errors.push(`${label} : à l'affiche sans période affichée.`);
      if (!production.poster_image_id) errors.push(`${label} : à l'affiche sans affiche.`);
    }
  }
  for (const release of tables.releases) {
    if (!release.title?.trim()) errors.push('Discographie : titre manquant sur une ligne.');
    if (!release.release_type) errors.push(`Sortie « ${release.title ?? '?'} » : type manquant.`);
    if (release.release_year === null) warnings.push(`Sortie « ${release.title ?? '?'} » : année manquante.`);
  }

  // Galerie.
  for (const [index, photo] of tables.photos.entries()) {
    const label = photo.title?.trim() ? `Photo « ${photo.title.trim()} »` : `Photo ${index + 1}`;
    if (!photo.image_id) errors.push(`Galerie : image manquante sur la ligne ${index + 1}.`);
    categoryOk(photo.category_id, 'photo', label);
  }

  // Tables vidées par erreur : le journal du build le dit.
  for (const name of Object.keys(PRIMARY_KEY) as (keyof ContentTables)[]) {
    if (!(name in mayBeEmpty) && name !== 'messages' && name !== 'site_state' && tables[name].length === 0) {
      const optional = ['releases', 'videos', 'pages', 'home_social_block', 'home_social_features', 'profile_key_info', 'social_links', 'categories'] as const;
      if ((optional as readonly string[]).includes(name) && !required.some((entry) => entry.table === name)) {
        warnings.push(`Table ${name} : aucune ligne publiée.`);
      }
    }
  }

  return { errors: [...new Set(errors)], warnings: [...new Set(warnings)] };
}
