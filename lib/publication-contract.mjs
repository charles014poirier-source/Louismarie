// Contrat des fonctions déployées (`publish`, `deploy-status`, fonctions SQL de publication),
// reproduit fidèlement pour que les scripts et l'administration s'y conforment et soient testés.
//
// Source : archive « louismarie-publication-securisee » (17 décembre 2026) — migration
// `secure_publication_state_and_callbacks` (copie dans supabase/migrations/) et fonctions
// (copies dans supabase/functions/). En cas d'évolution côté Supabase, mettre à jour ce port,
// ces copies et les tests. Aucune dépendance : ce module tourne dans Node comme dans le
// navigateur, et ne contient aucun secret.

/** Identifiant de publication : UUID v4, en minuscules ; `null` sinon. @param {unknown} value */
export function normalizePublicationId(value) {
  const id = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ? id : null;
}

/** Au moins 60 secondes entre deux demandes de publication (`claim_publication`). */
export const RATE_LIMIT_MS = 60 * 1000;
/** Une demande restée « requested » libère la place après 40 minutes ; « building », jamais. */
export const REQUESTED_EXPIRES_MS = 40 * 60 * 1000;
/** Longueur maximale de la raison d'un échec (`site_state.last_deploy_detail`). */
export const DETAIL_MAX = 300;

/** Ce que refuserait `deploy-status` avant de toucher à l'état ; `null` si la charge est valide. */
export function callbackProblem(payload) {
  const status = payload?.status;
  const run = payload?.github?.run_id;
  const deployment = payload?.cloudflare?.deployment_id ?? null;
  const detail = payload?.detail ?? null;
  const finish = payload?.finished_at ?? null;
  if (!normalizePublicationId(payload?.publication_id) || !['building', 'success', 'failed'].includes(status)) return 'invalid_payload';
  if (typeof run !== 'string' || !/^\d{1,24}$/.test(run)) return 'invalid_payload';
  if ((payload.trigger != null && payload.trigger !== 'workflow_dispatch') || (payload.github?.workflow != null && payload.github.workflow !== 'publish.yml') || (payload.cloudflare?.project != null && payload.cloudflare.project !== 'louismarie')) {
    return 'invalid_payload';
  }
  if (deployment !== null && (typeof deployment !== 'string' || !/^[A-Za-z0-9-]{8,64}$/.test(deployment))) return 'invalid_payload';
  if (detail !== null && (typeof detail !== 'string' || detail.length > DETAIL_MAX)) return 'invalid_payload';
  if (finish !== null && (typeof finish !== 'string' || !Number.isFinite(Date.parse(finish)))) return 'invalid_payload';
  if (status === 'success' && (!deployment || !finish || !/^[a-f0-9]{64}$/i.test(payload.content_hash ?? '') || !/^[a-f0-9]{64}$/i.test(payload.snapshot_hash ?? ''))) {
    return 'invalid_payload';
  }
  return null;
}

/**
 * Ligne `site_state` telle que les fonctions la lisent et l'écrivent.
 * @typedef {{ publication_id: string | null, last_deploy_status: string | null, publish_requested_at: string | null, github_run_id?: string | null, cloudflare_deployment_id?: string | null, last_deploy_detail?: string | null, last_published_at?: string | null, published_snapshot_at?: string | null, last_deploy_id?: string | null }} PublicationState
 */

/**
 * `claim_publication` : enregistre une demande. Renvoie la décision de la base et, quand la
 * demande est acceptée, l'état qui en résulte.
 * @param {PublicationState | null} state
 * @param {string} id
 * @param {{ now?: number }} [options]
 */
export function claimPublication(state, id, { now = Date.now() } = {}) {
  const publication = normalizePublicationId(id);
  if (!publication) return { decision: 'invalid' };
  if (!state) return { decision: 'missing' };
  const requestedAt = Date.parse(state.publish_requested_at ?? '') || 0;

  if (state.publication_id === publication) {
    // Même demande renvoyée (réseau, double clic) : rien à refaire, elle est déjà enregistrée.
    if (state.last_deploy_status === 'requested' || state.last_deploy_status === 'building') return { decision: 'duplicate', state };
    return { decision: 'finished', state };
  }
  const requestedRecently = state.last_deploy_status === 'requested' && (state.publish_requested_at === null || now - requestedAt <= REQUESTED_EXPIRES_MS);
  if (state.last_deploy_status === 'building' || requestedRecently) return { decision: 'busy', state };
  if (requestedAt > now - RATE_LIMIT_MS) return { decision: 'rate_limited', state };
  return {
    decision: 'claimed',
    state: {
      ...state,
      publication_id: publication,
      publish_requested_at: new Date(now).toISOString(),
      last_deploy_status: 'requested',
      github_run_id: null,
      cloudflare_deployment_id: null,
      last_deploy_detail: null,
    },
  };
}

/**
 * `record_deploy_callback` : enregistre un appel du workflow. Le nonce est vérifié par la table
 * `deploy_callback_nonces` ; `seenNonce` la remplace ici.
 * @param {Parameters<typeof claimPublication>[0]} state
 * @param {Record<string, any> & { nonce?: string }} callback
 * @param {{ now?: number, seenNonce?: (nonce: string) => boolean }} [options]
 */
export function recordCallback(state, callback, { now = Date.now(), seenNonce = () => false } = {}) {
  if (callbackProblem(callback)) return { decision: 'invalid' };
  const nonce = callback.nonce ?? '';
  const status = callback.status;
  const run = callback.github.run_id;
  const deployment = callback.cloudflare?.deployment_id ?? null;
  const finish = callback.finished_at ?? null;
  if (!/^[0-9a-f]{32}$/.test(nonce)) return { decision: 'invalid' };
  if (status === 'success' && (!finish || Date.parse(finish) > now + 5 * 60 * 1000)) return { decision: 'invalid' };
  if (seenNonce(nonce)) return { decision: 'replay' };
  if (!state || state.publication_id !== normalizePublicationId(callback.publication_id)) return { decision: 'stale' };
  if (state.github_run_id != null && state.github_run_id !== run) return { decision: 'wrong_run' };

  if (state.last_deploy_status === 'success' || state.last_deploy_status === 'failed') {
    // Même résultat renvoyé : sans effet. Tout autre résultat : une publication terminée ne se
    // remplace pas.
    if (state.last_deploy_status === status && state.github_run_id === run && (deployment === null || state.cloudflare_deployment_id === deployment)) return { decision: 'duplicate', state };
    return { decision: 'finished' };
  }
  if (status === 'building' && (state.last_deploy_status === 'requested' || state.last_deploy_status === 'building')) {
    return { decision: 'accepted', state: { ...state, last_deploy_status: 'building', github_run_id: run } };
  }
  // Un résultat n'arrive qu'après le début enregistré, pour la même exécution.
  if (state.last_deploy_status !== 'building' || state.github_run_id !== run) return { decision: 'wrong_transition' };
  if (status === 'success' && Date.parse(finish) < Date.parse(state.publish_requested_at ?? '')) return { decision: 'invalid' };
  return {
    decision: 'accepted',
    state: {
      ...state,
      last_deploy_status: status,
      github_run_id: run,
      cloudflare_deployment_id: deployment ?? state.cloudflare_deployment_id ?? null,
      last_deploy_detail: status === 'failed' ? (callback.detail ?? null) : null,
      last_published_at: status === 'success' ? finish : (state.last_published_at ?? null),
      // Par prudence : l'heure de la demande, pas celle du callback. Une édition faite depuis
      // reste signalée comme non publiée.
      published_snapshot_at: status === 'success' ? state.publish_requested_at : (state.published_snapshot_at ?? null),
      last_deploy_id: status === 'success' ? deployment : (state.last_deploy_id ?? null),
    },
  };
}

/** Refus, en clair. */
export const REFUSALS = {
  stale: 'la publication n’est pas celle en cours (inconnue ou déjà remplacée)',
  wrong_run: 'une autre exécution GitHub suit déjà cette publication',
  finished: 'publication déjà terminée : son résultat ne peut plus être modifié',
  wrong_transition: 'le début (building) n’a pas été enregistré pour cette exécution',
  replay: 'nonce déjà reçu : appel rejoué',
  invalid: 'charge utile invalide',
  unauthorized: 'signature, horodatage ou nonce refusé',
};

/** @param {string | null | undefined} code */
export function refusalText(code) {
  return REFUSALS[/** @type {keyof typeof REFUSALS} */ (code)] ?? String(code ?? 'raison non précisée');
}

/**
 * Ce que l'administration doit signaler pour une publication « en cours » depuis trop longtemps.
 * Une demande (`requested`) libère la place après 40 minutes ; une construction (`building`)
 * ne se déverrouille pas d'elle-même.
 * @param {string | null | undefined} status
 * @param {string | null | undefined} requestedAt
 * @param {number} [now]
 * @returns {'none' | 'requested-stale' | 'building-stale'}
 */
export function stall(status, requestedAt, now = Date.now()) {
  const at = Date.parse(requestedAt ?? '');
  if (!Number.isFinite(at) || now - at <= REQUESTED_EXPIRES_MS) return 'none';
  if (status === 'requested') return 'requested-stale';
  if (status === 'building') return 'building-stale';
  return 'none';
}
