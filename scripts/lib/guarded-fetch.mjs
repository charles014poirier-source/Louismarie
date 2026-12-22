// `fetch` contrôlé pour les scripts exécutés côté serveur (build, migration, publication).
// Avant chaque envoi, l'URL doit être en https, porter un hôte explicitement autorisé,
// ne contenir aucun identifiant, et la requête ne suit aucune redirection.

import { assertPublicHost } from './service-url.mjs';

function normalize(url) {
  const hasPort = url.port && url.port !== '443';
  return `${url.hostname.toLowerCase()}${hasPort ? `:${url.port}` : ''}`;
}

export function assertAllowedUrl(rawUrl, allowedHosts) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`URL invalide : ${String(rawUrl).slice(0, 80)}`);
  }

  if (url.protocol !== 'https:') throw new Error(`Protocole refusé (« ${url.protocol} ») : https requis.`);
  if (url.username || url.password) throw new Error('Identifiants interdits dans l’URL.');
  if (!allowedHosts.has(normalize(url))) {
    throw new Error(`Hôte refusé (« ${url.hostname} ») : seuls ${[...allowedHosts].join(', ')} sont autorisés.`);
  }
  return url;
}

// Retourne une fonction de signature `fetch`, restreinte aux hôtes donnés.
export function createGuardedFetch(allowedHosts) {
  const allowed = new Set(allowedHosts);
  return async function guardedFetch(input, init) {
    const target = typeof input === 'string' || input instanceof URL ? String(input) : input.url;
    assertAllowedUrl(target, allowed);
    return fetch(input, { ...init, redirect: 'error' });
  };
}

// Même fonction, après avoir vérifié une fois pour toutes que chaque hôte autorisé n'est ni
// local ni privé. `timeoutMs` borne chaque requête.
export async function createSafeFetch(allowedHosts, timeoutMs = 20_000) {
  for (const entry of allowedHosts) {
    await assertPublicHost(new URL(`https://${entry}`).hostname);
  }
  const guarded = createGuardedFetch(allowedHosts);
  return (input, init) => guarded(input, { signal: AbortSignal.timeout(timeoutMs), ...init });
}
