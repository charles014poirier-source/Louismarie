// Retour à la dernière version fonctionnelle du site (Cloudflare Pages, projet « louismarie »).
//
// Trois usages :
//   node scripts/rollback-deployment.mjs remember   avant un envoi : note la version en ligne
//   node scripts/rollback-deployment.mjs restore    après un envoi non confirmé : revient en arrière
//   node scripts/rollback-deployment.mjs            à la main : montre ce qui serait fait ; --apply l'exécute
//
// Le retour passe par l'API Cloudflare Pages : instantané, sans reconstruction. Il vise le
// déploiement de production réussi qui précédait la version en ligne. Puis le site public doit
// servir la fiche d'identité de cette version ; sans cela, le retour n'est pas déclaré fait.
// La version en ligne est le déploiement canonique de la production, pas le plus récent de la
// liste : après un retour arrière, le déploiement retiré reste le « dernier réussi ».
//
// Variables : CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID ; après `remember`,
// PREVIOUS_DEPLOYMENT_ID, PREVIOUS_CONTENT_HASH, PREVIOUS_PUBLICATION_ID ; à la main,
// DEPLOYMENT_ID (facultatif) désigne la version visée : identifiant complet du déploiement
// (UUID, voir scripts/lib/deployment.mjs). PAGES_PROJECT (louismarie), SITE_URL.
// Le jeton n'est jamais affiché.
import { appendFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSafeFetch } from './lib/guarded-fetch.mjs';
import { normalizeDeploymentId } from './lib/deployment.mjs';
import { fetchJson, publicSiteUrl, until } from './confirm-deployment.mjs';

const API_HOST = 'api.cloudflare.com';
const ALIAS_TIMEOUT_MS = 5 * 60 * 1000;

const log = (message) => console.log(`[retour arrière] ${message}`);

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Variable ${name} manquante.`);
  return value;
}

/** Déploiement de production mené à son terme avec succès : une version utilisable. */
export function isUsable(deployment) {
  return deployment?.environment === 'production' && deployment?.latest_stage?.status === 'success';
}

/** Du plus récent au plus ancien. */
export function newestFirst(deployments) {
  return [...deployments].sort((a, b) => (Date.parse(b.created_on ?? '') || 0) - (Date.parse(a.created_on ?? '') || 0));
}

/**
 * La version qui précédait celle identifiée par `currentId` : le déploiement utilisable plus
 * ancien le plus proche. `null` s'il n'y en a pas (première mise en ligne).
 */
export function previousDeployment(deployments, currentId) {
  const sorted = newestFirst(deployments);
  const index = sorted.findIndex((deployment) => deployment.id === currentId);
  if (index === -1) return null;
  return sorted.slice(index + 1).find(isUsable) ?? null;
}

/**
 * La version réellement en ligne sur la branche de production : le déploiement que Cloudflare
 * désigne comme canonique. Après un retour arrière, le déploiement retiré reste le « dernier
 * réussi » de la liste : le plus récent n'est donc pas forcément celui que le site sert.
 * @param {any} canonical déploiement canonique du projet (`canonical_deployment`), ou `null`
 * @param {any[]} deployments déploiements de production listés
 */
export function liveDeployment(canonical, deployments) {
  if (isUsable(canonical)) return canonical;
  return newestFirst(deployments).find(isUsable) ?? null;
}

/** La fiche servie est-elle bien celle de la version attendue ? */
export function sameVersion(info, expected) {
  if (!info || typeof info !== 'object') return false;
  if (expected.contentHash && info.contentHash !== expected.contentHash) return false;
  if (expected.publicationId && info.publicationId !== expected.publicationId) return false;
  return true;
}

// Adresse propre à un déploiement, si Cloudflare en a bien fourni une pour ce projet.
export function deploymentOrigin(deployment, project) {
  let url;
  try {
    url = new URL(deployment?.url ?? '');
  } catch {
    return null;
  }
  return url.protocol === 'https:' && !url.username && !url.password && url.hostname.endsWith(`.${project}.pages.dev`) ? url.origin : null;
}

async function listDeployments(apiFetch, { accountId, project, token }) {
  const result = await fetchJson(
    apiFetch,
    `https://${API_HOST}/client/v4/accounts/${accountId}/pages/projects/${encodeURIComponent(project)}/deployments?env=production&per_page=25`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (!result.success) throw new Error(`API Cloudflare : ${result.errors?.map((error) => error.code).join(', ') ?? 'réponse en échec'}.`);
  return result.result ?? [];
}

// Déploiement que Cloudflare sert sur la branche de production (voir `liveDeployment`).
async function fetchCanonicalDeployment(apiFetch, { accountId, project, token }) {
  const result = await fetchJson(
    apiFetch,
    `https://${API_HOST}/client/v4/accounts/${accountId}/pages/projects/${encodeURIComponent(project)}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (!result.success) throw new Error(`API Cloudflare : ${result.errors?.map((error) => error.code).join(', ') ?? 'réponse en échec'}.`);
  return result.result?.canonical_deployment ?? null;
}

async function describe(label, deployment, project) {
  const origin = deploymentOrigin(deployment, project);
  const info = origin
    ? await fetchJson(await createSafeFetch([new URL(origin).hostname]), `${origin}/build-info.json`, { headers: { 'cache-control': 'no-cache' } }).catch(() => null)
    : null;
  log(
    `${label} : ${deployment.id} (${deployment.created_on ?? 'date inconnue'})` +
      ` — commit ${String(deployment.deployment_trigger?.metadata?.commit_hash ?? '?').slice(0, 12)}` +
      (info ? `, publication ${info.publicationId ?? 'non identifiée'}, construite le ${info.builtAt ?? '?'}` : ', fiche du build illisible'),
  );
  return info;
}

async function output(values) {
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, values.map(([key, value]) => `${key}=${value ?? ''}\n`).join(''));
}

async function main() {
  const mode = process.argv[2] ?? 'manual';
  if (!['remember', 'restore', 'manual'].includes(mode)) {
    console.error('Usage : node scripts/rollback-deployment.mjs remember|restore [--apply]');
    process.exit(2);
  }
  const accountId = required('CLOUDFLARE_ACCOUNT_ID');
  if (!/^[0-9a-f]{32}$/i.test(accountId)) throw new Error('CLOUDFLARE_ACCOUNT_ID doit être un identifiant de compte Cloudflare (32 caractères hexadécimaux).');
  const token = required('CLOUDFLARE_API_TOKEN');
  const project = process.env.PAGES_PROJECT || 'louismarie';
  const site = await publicSiteUrl(process.env.SITE_URL || `https://${project}.pages.dev`);
  const apiFetch = await createSafeFetch([API_HOST]);
  const siteFetch = await createSafeFetch([site.host]);
  const auth = { accountId, project, token };

  if (mode === 'remember') {
    // La version en ligne, avant l'envoi : ce vers quoi on pourra revenir. C'est le déploiement
    // que Cloudflare sert, pas le plus récent de la liste.
    const deployments = await listDeployments(apiFetch, auth);
    const current = liveDeployment(await fetchCanonicalDeployment(apiFetch, auth), deployments);
    if (!current) {
      log('Aucune version en ligne identifiable : rien à quoi revenir si la première mise en ligne échoue.');
      await output([['known', 'false']]);
      return;
    }
    // La fiche attendue après un retour est celle que ce déploiement sert lui-même.
    const own = await describe('Version en ligne', current, project);
    const live = await fetchJson(siteFetch, `${site.origin}/build-info.json`, { headers: { 'cache-control': 'no-cache' } }).catch(() => null);
    const info = own ?? live;
    if (!info) {
      log('Fiche du build de la version en ligne illisible : rien à quoi vérifier un retour.');
      await output([['known', 'false']]);
      return;
    }
    if (own && live && own.contentHash !== live.contentHash) {
      log(`ATTENTION : le site ${site.host} ne sert pas la version que Cloudflare désigne comme en ligne (empreintes ${String(live.contentHash ?? '').slice(0, 12)}… et ${String(own.contentHash ?? '').slice(0, 12)}…). Le retour viserait le déploiement ${current.id}.`);
    }
    log(`Version en ligne : déploiement ${current.id}, publication ${info.publicationId ?? 'non identifiée'}, empreinte ${String(info.contentHash ?? '').slice(0, 12)}…`);
    await output([
      ['known', 'true'],
      ['deployment_id', current.id],
      ['content_hash', info.contentHash ?? ''],
      ['publication_id', info.publicationId ?? ''],
      ['commit', info.commit ?? ''],
    ]);
    return;
  }

  // `restore` (après un envoi non confirmé) ou manuel : désigner la version visée.
  const deployments = await listDeployments(apiFetch, auth);
  const current = liveDeployment(await fetchCanonicalDeployment(apiFetch, auth), deployments);
  let target;
  let expected = {};
  if (mode === 'restore') {
    target = deployments.find((deployment) => deployment.id === process.env.PREVIOUS_DEPLOYMENT_ID) ?? null;
    expected = { contentHash: process.env.PREVIOUS_CONTENT_HASH || '', publicationId: process.env.PREVIOUS_PUBLICATION_ID || '' };
    if (!target || !isUsable(target)) throw new Error('La version précédente notée avant l’envoi est introuvable ou inexploitable.');
  } else {
    // Version désignée à la main : par son identifiant complet uniquement (scripts/lib/deployment.mjs).
    const askedId = normalizeDeploymentId(process.env.DEPLOYMENT_ID);
    const asked = askedId ? deployments.find((deployment) => deployment.id === askedId) : null;
    target = asked ?? (current ? previousDeployment(deployments, current.id) : null);
  }
  if (current) await describe('Version en ligne', current, project);
  if (!target) throw new Error('Aucune version précédente utilisable : première mise en ligne, ou déploiements antérieurs en échec.');
  const targetInfo = await describe('Version de retour', target, project);
  if (current && target.id === current.id) throw new Error('La version de retour est déjà celle en ligne : rien à faire.');

  if (mode === 'manual' && !process.argv.includes('--apply')) {
    log(`Simulation : « --apply » rendrait la version ${target.id} au site ${site.host}, sans reconstruction.`);
    return;
  }
  if (!expected.contentHash && targetInfo?.contentHash) expected.contentHash = targetInfo.contentHash;

  const rolled = await fetchJson(
    apiFetch,
    `https://${API_HOST}/client/v4/accounts/${accountId}/pages/projects/${encodeURIComponent(project)}/deployments/${encodeURIComponent(target.id)}/rollback`,
    { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' } },
  );
  if (!rolled.success) throw new Error(`API Cloudflare : retour refusé (${rolled.errors?.map((error) => error.code).join(', ') ?? 'réponse en échec'}).`);

  // Le retour n'est déclaré fait que lorsque le site public sert cette version.
  await until('version précédente sur le site public', ALIAS_TIMEOUT_MS, async () => {
    const info = await fetchJson(siteFetch, `${site.origin}/build-info.json`, { headers: { 'cache-control': 'no-cache' } }).catch(() => null);
    return sameVersion(info, expected) ? info : null;
  });
  for (const route of ['/', '/cinema', '/theatre', '/musique', '/photos', '/infos']) {
    const response = await siteFetch(`${site.origin}${route}`, { headers: { 'cache-control': 'no-cache' } });
    if (response.status !== 200) throw new Error(`La page ${route} répond ${response.status} après le retour.`);
  }
  log(`Retour effectué : ${site.host} sert la version ${target.id}${expected.contentHash ? ` (empreinte ${expected.contentHash.slice(0, 12)}…)` : ''}.`);
  await output([['restored', 'true'], ['deployment_id', target.id]]);
}

// Le script ne s'exécute que lancé directement : importé par les tests, il ne contacte personne.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`::error::Retour arrière impossible : ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
