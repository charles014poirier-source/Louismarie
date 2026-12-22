import type { TypedClient } from '@/lib/content/list';
import { REQUESTED_EXPIRES_MS, normalizePublicationId } from '@/lib/publication-contract.mjs';

export type PublishResult = { ok: true; publicationId: string } | { ok: false; message: string };

// Demande la mise en ligne du site.
//
// L'appel passe par l'Edge Function `publish` : elle vérifie la session et le rôle, enregistre la
// demande dans la base, puis déclenche le workflow avec le même identifiant. Aucun secret ne
// transite par le navigateur. `200` veut dire « demande enregistrée », jamais « site en ligne » :
// l'état réel est lu dans `site_state`.
//
// Une relance réseau de la même demande reprend le même identifiant : la fonction la reconnaît
// et répond « déjà enregistrée » au lieu de refuser pour publication en cours. Un identifiant
// nouveau n'est créé que lorsque la demande précédente a abouti ou a expiré (40 minutes).
// Contrat : docs/publication.md.

const PENDING_KEY = 'lma:publication:en-attente';

function pendingId(): string | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_KEY);
    if (!raw) return null;
    const { id, at } = JSON.parse(raw) as { id?: unknown; at?: unknown };
    if (typeof at !== 'number' || Date.now() - at > REQUESTED_EXPIRES_MS) throw new Error('expirée');
    return normalizePublicationId(id);
  } catch {
    forgetPending();
    return null;
  }
}

function keepPending(id: string) {
  try {
    window.sessionStorage.setItem(PENDING_KEY, JSON.stringify({ id, at: Date.now() }));
  } catch {
    // Stockage indisponible : la relance repartira d'un identifiant neuf, sans gravité.
  }
}

/** Oublie la demande en attente (elle a abouti, ou elle est définitivement refusée). */
export function forgetPending() {
  try {
    window.sessionStorage.removeItem(PENDING_KEY);
  } catch {
    // Stockage indisponible : rien à oublier.
  }
}

/** Identifiant de la demande en attente, s'il y en a un. */
export function pendingPublicationId(): string | null {
  return pendingId();
}

// Code d'erreur renvoyé par la fonction (`{ "error": "…" }`), sans rien recopier d'autre.
async function errorCode(error: unknown): Promise<string | null> {
  const context = typeof error === 'object' && error !== null && 'context' in error ? (error as { context?: unknown }).context : null;
  if (!(context instanceof Response)) return null;
  try {
    const body = (await context.json()) as { error?: unknown };
    return typeof body?.error === 'string' ? body.error.slice(0, 64) : null;
  } catch {
    return null;
  }
}

/** Message en clair d'un refus de `publish`. */
export function publishMessage(status: number | undefined, code: string | null): string {
  switch (code) {
    case 'origin_not_allowed':
      return "Ce site n'est pas autorisé à demander la publication : prévenir l'administrateur technique (origine non autorisée).";
    case 'not_configured':
    case 'publication_not_configured':
      return "La publication n'est pas encore configurée côté serveur : prévenir l'administrateur technique.";
    case 'publication_rate_limited':
      return "Une publication vient d'être demandée : attendre au moins une minute avant de recommencer.";
    case 'publication_in_progress':
      return 'Une publication est déjà en cours : attendez qu’elle soit terminée.';
    case 'publication_already_finished':
      return 'Cette publication est déjà terminée : l’état affiché est le bon. Une nouvelle publication emportera les modifications restées hors ligne.';
    case 'github_dispatch_uncertain':
      return 'GitHub n’a pas répondu : la demande a peut-être été transmise. Ne pas relancer tout de suite — vérifier l’état dans un instant et, si besoin, l’onglet Actions de GitHub.';
    case 'github_unreachable':
      return 'GitHub a refusé ou n’a pas répondu. Vérifier l’état affiché et l’onglet Actions de GitHub avant de relancer.';
    case 'invalid_publication_id':
      return 'Identifiant de publication invalide : réessayer.';
    case 'payload_too_large':
      return 'Demande trop volumineuse : réessayer.';
    default:
      break;
  }
  switch (status) {
    case 401:
      return 'Votre session a expiré : reconnectez-vous.';
    case 403:
      return "Ce compte n'est pas autorisé à publier le site.";
    case 404:
    case 405:
      return "La publication automatique n'est pas encore activée sur ce projet.";
    case 409:
      return 'Une publication est déjà en cours.';
    case 429:
      return 'Attendre au moins une minute avant de recommencer.';
    case 502:
      return 'GitHub n’a pas pu être joint pour lancer la publication. Vérifier l’état avant de relancer.';
    case 503:
      return "La publication n'est pas encore configurée côté serveur : prévenir l'administrateur technique.";
    default:
      if (status === undefined) return 'Connexion impossible : vérifiez votre accès à Internet.';
      return 'La publication n’a pas pu être demandée. Réessayez dans un instant.';
  }
}

export async function requestPublish(client: TypedClient): Promise<PublishResult> {
  const publicationId = pendingId() ?? normalizePublicationId(crypto.randomUUID());
  if (!publicationId) return { ok: false, message: 'Identifiant de publication impossible à créer dans ce navigateur.' };
  keepPending(publicationId);

  const { error } = await client.functions.invoke('publish', { method: 'POST', body: { publication_id: publicationId } });
  if (!error) return { ok: true, publicationId };

  const status = 'context' in error && error.context instanceof Response ? error.context.status : undefined;
  const code = await errorCode(error);
  // Refus définitif : cette demande ne sera plus relancée sous le même identifiant. Après un
  // `502` de GitHub non plus : ou la base a marqué la demande en échec, ou elle est restée
  // « demandée » — dans les deux cas, un nouvel essai doit repartir proprement.
  const final =
    ['publication_already_finished', 'invalid_publication_id', 'origin_not_allowed', 'not_configured', 'publication_not_configured', 'github_unreachable', 'github_dispatch_uncertain'].includes(code ?? '') ||
    [400, 401, 403, 404, 405, 413, 502].includes(status ?? 0);
  if (final) forgetPending();
  return { ok: false, message: publishMessage(status, code) };
}
