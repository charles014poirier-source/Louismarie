// Confirme qu'une mise en ligne a réellement réussi, avant d'écrire « success » quelque part.
//
//   node scripts/confirm-deployment.mjs
//
// Trois preuves, dans cet ordre :
//   1. l'API Cloudflare déclare ce déploiement « success », en production ;
//   2. l'adresse propre au déploiement sert la fiche d'identité de ce build (build-info.json) ;
//   3. l'adresse publique du site sert cette même fiche, et chaque page exportée répond 200.
// Tant qu'une preuve manque, on réessaie (quelques minutes au plus). Si une preuve échoue
// franchement, le script échoue : la publication est alors signalée « failed ».
//
// Variables : CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, DEPLOYMENT_ID, GITHUB_SHA, et en
// option PUBLICATION_ID (identifiant de la publication demandée), PAGES_PROJECT (louismarie),
// SITE_URL (https://<projet>.pages.dev par défaut).
// DEPLOYMENT_ID est l'identifiant complet du déploiement (UUID), tel que l'étape d'envoi le
// renvoie (`pages-deployment-id`) : jamais son préfixe court ni son adresse, jamais un
// identifiant déduit de la liste des déploiements. Voir scripts/lib/deployment.mjs.
// Le jeton n'est jamais affiché.
import { appendFile, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createSafeFetch } from './lib/guarded-fetch.mjs';
import { deploymentUrlFor, normalizeDeploymentId, requireDeploymentId } from './lib/deployment.mjs';
import { normalizePublicationId } from './lib/publication.mjs';
import { resolveAllowedUrl } from './lib/service-url.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = path.join(ROOT, 'out');
const API_HOST = 'api.cloudflare.com';
const STAGE_TIMEOUT_MS = 5 * 60 * 1000;
const ALIAS_TIMEOUT_MS = 3 * 60 * 1000;

const log = (message) => console.log(`[confirmation] ${message}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Variable ${name} manquante.`);
  return value;
}

export async function fetchJson(safeFetch, url, init) {
  const response = await safeFetch(url, init);
  if (!response.ok) throw new Error(`HTTP ${response.status} sur ${new URL(url).pathname}`);
  return response.json();
}

// Attends que `check` renvoie une valeur, ou relance sa dernière erreur une fois le délai dépassé.
export async function until(label, timeoutMs, check, intervalMs = 5_000) {
  const startedAt = Date.now();
  let lastError = null;
  do {
    try {
      const value = await check();
      if (value !== null && value !== undefined) return value;
      lastError = null;
    } catch (error) {
      lastError = error;
    }
    await sleep(intervalMs);
  } while (Date.now() - startedAt < timeoutMs);
  throw lastError ?? new Error(`${label} : délai dépassé (${Math.round(timeoutMs / 60_000)} min).`);
}

// 1. État du déploiement selon Cloudflare. `null` tant qu'il n'est pas terminé.
export async function deploymentState(safeFetch, { accountId, project, deploymentId, token, commit }) {
  const result = await fetchJson(
    safeFetch,
    `https://${API_HOST}/client/v4/accounts/${accountId}/pages/projects/${encodeURIComponent(project)}/deployments/${encodeURIComponent(deploymentId)}`,
    { headers: { authorization: `Bearer ${token}` } },
  );
  if (!result.success) throw new Error(`API Cloudflare : ${result.errors?.map((error) => error.code).join(', ') ?? 'réponse en échec'}.`);

  const deployment = result.result;
  const stage = deployment?.latest_stage?.status;
  if (stage === 'failure' || stage === 'canceled') throw new Error(`Cloudflare déclare le déploiement « ${String(stage)} ».`);
  if (stage !== 'success') return null;

  if (deployment.environment !== 'production') {
    throw new Error(`Le déploiement est en environnement « ${String(deployment.environment)} » : la branche de production du projet Pages n'est sans doute pas celle attendue.`);
  }
  const deployedCommit = deployment.deployment_trigger?.metadata?.commit_hash;
  if (commit && deployedCommit && deployedCommit !== commit) {
    throw new Error(`Le déploiement porte le commit ${String(deployedCommit).slice(0, 12)}, attendu ${String(commit).slice(0, 12)}.`);
  }
  return deployment;
}

// 2 et 3. La fiche d'identité servie est-elle celle de ce build ? `expected` porte l'empreinte
// du contenu et, quand le build fait partie d'une publication demandée, l'identifiant de
// celle-ci : c'est la preuve que la version attendue est bien celle qui est servie.
export async function servedBuild(safeFetch, origin, expected) {
  const info = await fetchJson(safeFetch, `${origin}/build-info.json?v=${expected.contentHash}`, {
    headers: { 'cache-control': 'no-cache' },
  }).catch(() => null);
  if (info?.contentHash !== expected.contentHash) return null;
  if (expected.publicationId && info.publicationId !== expected.publicationId) return null;
  return info;
}

// Adresse du site public : https, hôte vérifié, sans identifiant.
export async function publicSiteUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('SITE_URL n’est pas une adresse valide.');
  }
  return resolveAllowedUrl(parsed.origin, new Set([parsed.host]), 'SITE_URL');
}

// Chemin public de chaque page exportée : index.html → /, cinema.html → /cinema.
export async function exportedRoutes(dir, prefix = '') {
  const routes = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) routes.push(...(await exportedRoutes(path.join(dir, entry.name), relative)));
    else if (entry.name.endsWith('.html') && entry.name !== '404.html') {
      routes.push(relative === 'index.html' ? '/' : `/${relative.replace(/\.html$/, '')}`.replace(/\/index$/, ''));
    }
  }
  return routes.sort();
}

async function main() {
  const accountId = required('CLOUDFLARE_ACCOUNT_ID');
  if (!/^[0-9a-f]{32}$/i.test(accountId)) throw new Error('CLOUDFLARE_ACCOUNT_ID doit être un identifiant de compte Cloudflare (32 caractères hexadécimaux).');
  const token = required('CLOUDFLARE_API_TOKEN');
  const project = process.env.PAGES_PROJECT || 'louismarie';
  // Identifiant complet du déploiement : l'API Pages et Supabase n'en veulent qu'à lui.
  const deploymentId = requireDeploymentId(process.env.DEPLOYMENT_ID);
  const commit = process.env.GITHUB_SHA || null;

  const local = JSON.parse(await readFile(path.join(OUT_DIR, 'build-info.json'), 'utf8'));
  if (typeof local.contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(local.contentHash)) {
    throw new Error('out/build-info.json ne porte pas d’empreinte de contenu : lancer d’abord le build complet.');
  }
  if (commit && local.commit && local.commit !== commit) {
    throw new Error(`out/build-info.json annonce le commit ${String(local.commit).slice(0, 12)}, attendu ${commit.slice(0, 12)}.`);
  }
  const hash = local.contentHash;
  // La version attendue est celle de la publication demandée : la fiche servie doit en
  // porter l'identifiant, en plus de l'empreinte du contenu.
  if (process.env.PUBLICATION_ID && !normalizePublicationId(process.env.PUBLICATION_ID)) {
    throw new Error('PUBLICATION_ID n’est pas un identifiant de publication valide (UUID attendu).');
  }
  const expected = { contentHash: hash, publicationId: normalizePublicationId(process.env.PUBLICATION_ID) };

  // 1. Déploiement terminé et réussi.
  const apiFetch = await createSafeFetch([API_HOST]);
  const deployment = await until('état du déploiement', STAGE_TIMEOUT_MS, () =>
    deploymentState(apiFetch, { accountId, project, deploymentId, token, commit }),
  );
  log('Cloudflare déclare le déploiement réussi, en production.');

  // Cloudflare répond bien pour le déploiement demandé, et l'adresse qu'il lui attribue porte
  // le préfixe de son identifiant, sur le domaine du projet. Aucune adresse n'est recopiée.
  if (normalizeDeploymentId(deployment.id) !== deploymentId) {
    throw new Error(`Cloudflare a répondu pour le déploiement « ${String(deployment.id).slice(0, 36)} », pas pour « ${deploymentId} ».`);
  }
  const deploymentOrigin = deploymentUrlFor(deploymentId, deployment.url, project);
  if (!deploymentOrigin) {
    throw new Error(`Adresse de déploiement inattendue pour « ${deploymentId} » (hôte « ${String(deployment.url ?? '').slice(0, 80)} »).`);
  }
  const deploymentUrl = new URL(deploymentOrigin);
  const site = await publicSiteUrl(process.env.SITE_URL || `https://${project}.pages.dev`);
  const siteFetch = await createSafeFetch([site.host]);
  const deploymentFetch = await createSafeFetch([deploymentUrl.host]);

  // 2. Ce déploiement sert ce build.
  await until('fiche du build sur le déploiement', STAGE_TIMEOUT_MS, () => servedBuild(deploymentFetch, deploymentUrl.origin, expected));
  log(`Le déploiement ${deploymentUrl.hostname} sert bien ce build (empreinte ${hash.slice(0, 12)}…${expected.publicationId ? `, publication ${expected.publicationId}` : ''}).`);

  // 3. L'adresse publique du site aussi.
  await until('fiche du build sur le site public', ALIAS_TIMEOUT_MS, () => servedBuild(siteFetch, site.origin, expected));
  log(`Le site public ${site.host} sert ce build.`);

  // 4. Chaque page exportée répond 200 sur le site public.
  const routes = await exportedRoutes(OUT_DIR);
  for (const route of routes) {
    const response = await siteFetch(`${site.origin}${route === '/' ? '/' : route}?v=${hash}`, { headers: { 'cache-control': 'no-cache' } });
    if (response.status !== 200) throw new Error(`La page ${route} répond ${response.status} sur le site public.`);
  }
  log(`${routes.length} pages répondent 200 sur le site public.`);

  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `confirmed=true\nsite_url=${site.origin}\n`);
}

// Le script ne s'exécute que lancé directement : importé par les tests, il ne contacte personne.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`::error::Mise en ligne non confirmée : ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
