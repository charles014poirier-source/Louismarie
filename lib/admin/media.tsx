'use client';

// Aperçus des images de la médiathèque, par des adresses signées d'une heure.
//
// Le bucket est privé : rien n'est adressable directement. Le fichier en service d'une variante
// se lit dans le dossier de l'image (un remplacement versionné laisse l'ancien fichier en
// place), puis une adresse temporaire est demandée. Une même image n'est résolue qu'une fois.
//
// Les adresses expirent : elles sont renouvelées avant leur terme, sans recharger la page. Un
// seul minuteur surveille toutes les adresses connues ; celles qui expirent dans moins de dix
// minutes sont signées à nouveau, et chaque aperçu affiché reçoit la nouvelle adresse. Une
// image qui cesse de s'afficher (adresse déjà expirée, onglet revenu de l'arrière-plan) est
// renouvelée à la volée.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { MEDIA_BUCKET, currentVariantFiles } from '@/lib/content/storage';
import type { Row } from '@/lib/content/tables';
import { getAdminClient } from '@/lib/admin/client';

export type ImageRow = Row<'images'>;
type ImageRef = Pick<ImageRow, 'id' | 'storage_folder' | 'format'>;

const SIGNED_SECONDS = 3600;
const RENEW_BEFORE_MS = 10 * 60 * 1000;
const TICK_MS = 60 * 1000;

interface Entry {
  url: string;
  /** Moment à partir duquel l'adresse doit être renouvelée. */
  renewAt: number;
  width: number;
  image: ImageRef;
  pending: Promise<string> | null;
}

const entries = new Map<string, Entry>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let watching = false;

function notify() {
  for (const listener of listeners) listener();
}

// Liste le dossier de l'image et signe le fichier en service de la variante la plus proche de
// la largeur demandée. Un échec laisse l'adresse précédente en place jusqu'au prochain essai.
async function sign(image: ImageRef, width: number): Promise<{ url: string; renewAt: number }> {
  const folder = image.storage_folder;
  const format = image.format || 'webp';
  if (!folder) throw new Error('Image sans dossier de stockage.');
  const client = getAdminClient();
  const { data, error } = await client.storage.from(MEDIA_BUCKET).list(folder, { limit: 100, sortBy: { column: 'name', order: 'asc' } });
  if (error) throw new Error(error.message);
  const files = currentVariantFiles((data ?? []).map((object) => object.name), format);
  const widths = [...files.keys()];
  const chosen = widths.find((candidate) => candidate >= width) ?? widths.at(-1);
  const name = chosen === undefined ? undefined : files.get(chosen);
  if (name === undefined) throw new Error('Aucun fichier en service pour cette image.');
  const signed = await client.storage.from(MEDIA_BUCKET).createSignedUrl(`${folder}/${name}`, SIGNED_SECONDS);
  if (!signed.data?.signedUrl) throw new Error(signed.error?.message ?? 'Adresse signée refusée.');
  return { url: signed.data.signedUrl, renewAt: Date.now() + SIGNED_SECONDS * 1000 - RENEW_BEFORE_MS };
}

function renew(entry: Entry): Promise<string> {
  if (entry.pending) return entry.pending;
  entry.pending = sign(entry.image, entry.width)
    .then((fresh) => {
      entry.url = fresh.url;
      entry.renewAt = fresh.renewAt;
      notify();
      return fresh.url;
    })
    .finally(() => {
      entry.pending = null;
    });
  return entry.pending;
}

function tick() {
  const now = Date.now();
  for (const entry of entries.values()) {
    if (now >= entry.renewAt) renew(entry).catch(() => undefined);
  }
}

function watch() {
  if (watching) return;
  watching = true;
  timer = setInterval(tick, TICK_MS);
  // Un onglet en arrière-plan ralentit les minuteurs : au retour, on vérifie tout de suite.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  watch();
  return () => {
    listeners.delete(listener);
  };
}

/** Oublie une image (supprimée) : son adresse n'a plus à être renouvelée. */
export function forgetMedia(id: string) {
  entries.delete(id);
  notify();
}

/** Force le renouvellement d'une adresse (aperçu qui ne s'affiche plus). */
export function renewMedia(id: string) {
  const entry = entries.get(id);
  if (entry) renew(entry).catch(() => undefined);
}

/**
 * Adresse signée de la variante la plus proche de `width`, ou vide tant qu'elle n'est pas prête.
 * Elle se renouvelle d'elle-même avant d'expirer : le composant est mis à jour, la page reste.
 */
export function useMediaUrl(image: ImageRef | undefined, width = 160): string {
  const id = image?.id ?? '';
  const folder = image?.storage_folder ?? '';
  const format = image?.format ?? '';

  const load = useCallback(() => {
    if (!id) return;
    const known = entries.get(id);
    if (known && known.image.storage_folder === folder && known.image.format === format) {
      if (Date.now() >= known.renewAt) renew(known).catch(() => undefined);
      return;
    }
    const entry: Entry = { url: known?.url ?? '', renewAt: Number.POSITIVE_INFINITY, width, image: { id, storage_folder: folder, format } as ImageRef, pending: null };
    entries.set(id, entry);
    renew(entry).catch(() => undefined);
  }, [id, folder, format, width]);

  useEffect(() => {
    load();
  }, [load]);

  const snapshot = useCallback(() => entries.get(id)?.url ?? '', [id]);
  return useSyncExternalStore<string>(subscribe, snapshot, () => '');
}

/** Aperçu d'une image, avec son texte alternatif. Une adresse expirée est renouvelée à la volée. */
export function MediaThumb({ image, size = 48, className = '' }: { image: ImageRef | undefined; size?: number; className?: string }) {
  const url = useMediaUrl(image, 160);
  const id = image?.id ?? '';
  return (
    <span className={`shrink-0 overflow-hidden rounded-md bg-zinc-100 ${className}`} style={{ width: size, height: size }}>
      {url ? (
        <img
          src={url}
          alt={(image as ImageRow | undefined)?.alt ?? ''}
          className="h-full w-full object-cover"
          loading="lazy"
          onError={() => renewMedia(id)}
        />
      ) : null}
    </span>
  );
}
