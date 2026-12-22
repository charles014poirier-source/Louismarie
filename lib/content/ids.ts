// Petits utilitaires partagés par le mapping et les scripts de migration.

import { createHash } from 'node:crypto';

/** Identifiant de forme UUID, reproductible pour une même clé : simulations, tests et images migrées. */
export function stableUuid(key: string): string {
  const hex = createHash('sha256').update(key).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Identifiant d'une image, choisi avant son insertion dans la médiathèque : la base impose en
 * effet que son dossier de stockage soit `images/<identifiant de la ligne>`. Déterministe, pour
 * qu'une migration rejouée retrouve la même image au lieu d'en créer un doublon.
 * @param src Clé logique de l'image, telle que les composants la citent (`/images/…`).
 */
export function imageIdFor(src: string): string {
  return stableUuid(`image:${src}`);
}

/** Identifiant d'une catégorie, déterministe lui aussi : la base ne génère pas les identifiants. */
export function categoryIdFor(kind: string, label: string): string {
  return stableUuid(`category:${kind}:${label}`);
}

/** Identifiant d'un réseau social, déterministe (la plateforme, sans casse). */
export function socialIdFor(platform: string): string {
  return stableUuid(`social:${platform.trim().toLowerCase()}`);
}

/** Étiquette de catégorie sous forme d'identifiant : minuscules, sans accent, mots reliés par des tirets. */
export function slugify(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Titre réduit pour comparer des titres entre eux : minuscules, sans accent ni ponctuation. */
export function normalizeTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Première année d'une mention comme « 2022/23 », « 2021/2022 » ou « 2003-2004 ». */
export function startYear(label: string): number | null {
  const match = label.match(/\d{4}/);
  return match ? Number(match[0]) : null;
}
