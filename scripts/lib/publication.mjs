// Identifiant de publication et signature des appels faits par GitHub Actions à l'Edge
// Function `deploy-status`. Le contrat complet est dans docs/publication.md.
//
// Un appel signé prouve trois choses à la fonction, sans jamais lui transmettre le secret :
//   - l'appel vient de quelqu'un qui connaît `DEPLOY_STATUS_SECRET` (HMAC-SHA256) ;
//   - il est récent (horodatage, cinq minutes de tolérance) ;
//   - il n'a pas déjà été reçu (nonce unique, à mémoriser côté fonction).
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { normalizePublicationId } from '../../lib/publication-contract.mjs';

// Identifiant de publication : UUID v4, créé par l'administration et enregistré par la fonction
// `publish` avant tout déclenchement. Le workflow le reçoit et ne s'en invente jamais un.
export { normalizePublicationId };

/** Fenêtre de validité d'un appel signé, en secondes. */
export const CALLBACK_MAX_AGE_SECONDS = 300;

const NONCE = /^[0-9a-f]{32}$/;
const SIGNATURE = /^sha256=[0-9a-f]{64}$/i;

/**
 * Ce qui est signé : horodatage, nonce et corps, dans cet ordre.
 * @param {string | number} timestamp
 * @param {string} nonce
 * @param {string} body
 */
export function callbackMessage(timestamp, nonce, body) {
  return `${timestamp}.${nonce}.${body}`;
}

/**
 * @param {string} secret
 * @param {string | number} timestamp
 * @param {string} nonce
 * @param {string} body
 */
export function signCallback(secret, timestamp, nonce, body) {
  return `sha256=${createHmac('sha256', secret).update(callbackMessage(timestamp, nonce, body), 'utf8').digest('hex')}`;
}

/**
 * En-têtes d'un appel signé. Le secret reste sur la machine qui signe.
 * @param {string} secret
 * @param {string} body
 * @param {{ now?: number, nonce?: string }} [options]
 */
export function signedCallbackHeaders(secret, body, { now = Date.now(), nonce = randomBytes(16).toString('hex') } = {}) {
  const timestamp = String(Math.floor(now / 1000));
  return {
    timestamp: Number(timestamp),
    nonce,
    headers: {
      'content-type': 'application/json',
      'x-lma-timestamp': timestamp,
      'x-lma-nonce': nonce,
      'x-lma-signature': signCallback(secret, timestamp, nonce, body),
    },
  };
}

/**
 * Vérification d'un appel, telle que la fonction la fait : référence pour son autrice ou
 * auteur, et pour les tests. Renvoie la raison du refus, ou `null` si l'appel est accepté.
 * L'ordre des contrôles ne révèle rien : la signature est comparée en temps constant, et un
 * appel refusé l'est sans dire lequel des trois a échoué (la raison n'est journalisée que côté
 * fonction).
 * @param {string} secret
 * @param {{ timestamp: unknown, nonce: unknown, signature: unknown }} head
 * @param {string} body
 * @param {{ now?: number, seenNonce?: (nonce: string) => boolean, maxAge?: number }} [options]
 * @returns {'signature' | 'timestamp' | 'nonce' | null}
 */
export function verifyCallback(secret, head, body, { now = Date.now(), seenNonce = () => false, maxAge = CALLBACK_MAX_AGE_SECONDS } = {}) {
  const timestamp = typeof head.timestamp === 'string' || typeof head.timestamp === 'number' ? String(head.timestamp) : '';
  const nonce = typeof head.nonce === 'string' ? head.nonce : '';
  const signature = typeof head.signature === 'string' && SIGNATURE.test(head.signature) ? head.signature.toLowerCase() : 'sha256=';
  const expected = Buffer.from(signCallback(secret, timestamp, nonce, body));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return 'signature';

  const seconds = Number(timestamp);
  if (!Number.isInteger(seconds) || Math.abs(Math.floor(now / 1000) - seconds) > maxAge) return 'timestamp';
  if (!NONCE.test(nonce) || seenNonce(nonce)) return 'nonce';
  return null;
}
