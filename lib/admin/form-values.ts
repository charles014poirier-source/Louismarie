// Descente et remontée des valeurs d'un formulaire : ce qu'un écran montre, ce que la base
// attend, et ce qu'un formulaire refuse avant d'écrire. Pur, sans React : testable tel quel.

import type { TableSpec } from '@/lib/admin/schema';

export type FormValue = string | boolean;

export const lines = (value: unknown): string[] =>
  String(value ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

/** Valeurs affichées par le formulaire à l'ouverture : celles de la ligne, ou vides. */
export function initialForm(spec: TableSpec, row: Record<string, unknown> | null): Record<string, FormValue> {
  const form: Record<string, FormValue> = {};
  for (const field of spec.fields) {
    const raw = row?.[field.key];
    if (field.type === 'boolean') form[field.key] = raw === true;
    else if (field.type === 'list') form[field.key] = Array.isArray(raw) ? raw.join('\n') : '';
    else if (field.type === 'number') form[field.key] = typeof raw === 'number' ? String(raw) : '';
    else form[field.key] = typeof raw === 'string' ? raw : '';
  }
  if (spec.publishable) form.is_published = row ? row.is_published !== false : false;
  return form;
}

/** Valeurs à écrire dans la base : vide devient null, une liste redevient un tableau. */
export function toValues(spec: TableSpec, form: Record<string, FormValue>): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const field of spec.fields) {
    const value = form[field.key];
    const text = String(value ?? '').trim();
    if (field.type === 'boolean') values[field.key] = value === true;
    else if (field.type === 'list') values[field.key] = lines(value);
    else if (field.type === 'number') values[field.key] = text === '' ? null : Number(text);
    else values[field.key] = text || null;
  }
  if (spec.publishable) values.is_published = form.is_published === true;
  return values;
}

const isHttps = (value: string) => {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
};

/** Ce qu'un formulaire refuse avant d'écrire : champ par champ, en clair. */
export function formProblems(spec: TableSpec, form: Record<string, FormValue>): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const field of spec.fields) {
    const value = form[field.key];
    const text = String(value ?? '').trim();
    const empty = field.type === 'list' ? lines(value).length === 0 : text === '';
    if (empty) {
      if (field.required) problems[field.key] = 'Ce champ est obligatoire.';
      continue;
    }
    if (field.type === 'url' && !(text.startsWith('/') || isHttps(text))) problems[field.key] = 'Adresse invalide : chemin du site (/theatre) ou adresse https.';
    else if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) problems[field.key] = 'Adresse e-mail invalide.';
    else if (field.type === 'focus' && !/^\d{1,3}% \d{1,3}%$/.test(text)) problems[field.key] = 'Format attendu : deux pourcentages séparés par un espace, par exemple 50% 0%.';
    else if (field.type === 'number' && !/^\d{1,4}$/.test(text)) problems[field.key] = 'Un nombre entier est attendu.';
    else if (field.key === 'slug' && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(text)) problems[field.key] = 'Lettres sans accent, chiffres et tirets seulement (court-metrage).';
    else if (field.maxLength && text.length > field.maxLength) problems[field.key] = `${field.maxLength} caractères au maximum.`;
  }
  // Une information affichée en texte ne porte qu'une ligne : c'est la règle de la base.
  if (form.display === 'text' && lines(form.items).length > 1) problems.items = 'Une information affichée en texte ne porte qu’une seule ligne. Pour plusieurs mentions, choisir l’affichage « Badges ».';
  // Une production à l'affiche annonce sa période.
  if (form.is_featured === true && !String(form.featured_label ?? '').trim()) problems.featured_label = 'Une production à l’affiche doit annoncer sa période.';
  return problems;
}
