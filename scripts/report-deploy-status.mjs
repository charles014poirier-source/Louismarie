// Transmet l'état d'une publication à Supabase (ligne `site_state`, par l'Edge Function
// `deploy-status`), pour que l'administration affiche « Publication en cours », « Site à jour »
// ou « Échec de la dernière publication ».
//
//   node scripts/report-deploy-status.mjs building   en début de workflow, avant toute construction
//   node scripts/report-deploy-status.mjs result     en fin de workflow, quel que soit le résultat
//
// Contrat de la fonction déployée (docs/publication.md) :
//   - statuts `building`, `success`, `failed` — jamais `failure` ;
//   - appel signé : HMAC-SHA256 de « horodatage.nonce.corps », le secret ne voyage pas ;
//   - `building` est enregistré seulement pour la publication demandée (fonction `publish`) ;
//   - un résultat n'arrive qu'après le début enregistré, pour la même exécution GitHub.
//
// Toute réponse autre que 2xx arrête la publication : un état non transmis ne doit jamais
// être pris pour acquis, et rien n'est envoyé à Cloudflare sans `building` enregistré.
// `success` n'est envoyé que si la mise en ligne a été confirmée.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createSafeFetch } from './lib/guarded-fetch.mjs';
import { normalizeDeploymentId } from './lib/deployment.mjs';
import { refusalText } from './lib/deploy-state.mjs';
import { normalizePublicationId, signedCallbackHeaders } from './lib/publication.mjs';
import { resolveServiceUrl } from './lib/service-url.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const FUNCTION = 'deploy-status';
const MODES = new Set(['building', 'result']);
const MAX_DETAIL = 300;

const log = (message) => console.log(`[état] ${message}`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Adresse propre au déploiement, si elle en a bien la forme ; jamais recopiée telle quelle.
export function safeDeployUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    const safe = url.protocol === 'https:' && !url.username && !url.password && url.hostname.endsWith('.pages.dev');
    return safe ? url.origin : null;
  } catch {
    return null;
  }
}

// Ce qui a arrêté la publication, en clair pour la personne qui administre le site. Les
// valeurs lues sont celles de GitHub (`success`, `failure`, `skipped`). Rien d'autre n'y figure :
// ni secret, ni jeton, ni identifiant technique.
export function failureDetail(env) {
  if (env.TEST_RESULT === 'failure') return 'Les tests ont échoué : ce code ne donne pas un site fiable. Le site en ligne n’a pas été modifié.';
  if (env.BUILD_RESULT === 'failure') return 'Le site n’a pas pu être construit (contenu publié incomplet ou code en erreur). Le site en ligne n’a pas été modifié.';
  if (env.SNAPSHOT_RESULT === 'failure') return 'Le contenu a été modifié pendant la construction. La publication a été annulée : la relancer quand les modifications sont terminées.';
  if (env.CHECK_RESULT === 'failure') return 'Le contrôle du site exporté a échoué (fichier inattendu ou secret détecté). Le site en ligne n’a pas été modifié.';
  if (env.DEPLOY_RESULT === 'failure') return 'L’envoi des fichiers vers Cloudflare a échoué. Le site en ligne n’a pas été modifié.';
  // Après l'envoi, la version précédente reprend sa place tant que la mise en ligne n'est pas confirmée.
  if (env.ROLLBACK_DONE === 'true') return 'La mise en ligne n’a pas pu être confirmée : la nouvelle version a été retirée et le site est revenu à la version précédente.';
  if (env.ROLLBACK_RESULT === 'failure') return 'La mise en ligne n’a pas pu être confirmée, et le retour à la version précédente a échoué : intervenir dans Cloudflare Pages (docs/publication.md).';
  if (env.CONFIRM_RESULT === 'failure') return 'La mise en ligne n’a pas pu être confirmée, et aucune version précédente n’était disponible : vérifier le site dans Cloudflare Pages.';
  return 'Publication interrompue avant la fin (annulée ou arrêtée). Vérifier le journal sur GitHub.';
}

async function localBuildInfo() {
  try {
    const info = JSON.parse(await readFile(path.join(ROOT, 'out/build-info.json'), 'utf8'));
    return { contentHash: typeof info.contentHash === 'string' ? info.contentHash : null, snapshotHash: typeof info.snapshotHash === 'string' ? info.snapshotHash : null };
  } catch {
    return { contentHash: null, snapshotHash: null };
  }
}

/**
 * Charge utile envoyée à la fonction, pure : `env` est l'environnement du workflow, `info` la
 * fiche du build lue localement.
 * @param {'building' | 'result'} mode
 * @param {Record<string, string | undefined>} env
 * @param {{ contentHash: string | null, snapshotHash?: string | null }} info
 */
export function statusPayload(mode, env, info) {
  // Identifiant complet du déploiement (UUID), tel que l'étape d'envoi le renvoie ; absent ou
  // malformé, il n'est pas retransmis.
  const deploymentId = normalizeDeploymentId(env.DEPLOYMENT_ID);
  const base = {
    publication_id: normalizePublicationId(env.PUBLICATION_ID),
    trigger: 'workflow_dispatch',
    commit: env.GITHUB_SHA ?? null,
    github: {
      workflow: 'publish.yml',
      // Chaîne de chiffres, exigée par la fonction pour chaque appel.
      run_id: typeof env.GITHUB_RUN_ID === 'string' && /^\d+$/.test(env.GITHUB_RUN_ID) ? env.GITHUB_RUN_ID : null,
      run_attempt: Number(env.GITHUB_RUN_ATTEMPT) || 1,
      run_url:
        env.GITHUB_SERVER_URL && env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID
          ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`
          : null,
    },
    cloudflare: {
      project: env.PAGES_PROJECT || 'louismarie',
      deployment_id: deploymentId,
      deployment_url: mode === 'result' ? safeDeployUrl(env.DEPLOYMENT_URL ?? '') : null,
    },
    content_hash: info.contentHash,
    snapshot_hash: info.snapshotHash ?? null,
  };
  if (mode === 'building') return { ...base, status: 'building', finished_at: null, detail: null };
  const confirmed = env.CONFIRMED === 'true';
  return {
    ...base,
    status: confirmed ? 'success' : 'failed',
    finished_at: new Date().toISOString(),
    detail: confirmed ? null : failureDetail(env).slice(0, MAX_DETAIL),
  };
}

// Ce qu'une réponse non acceptée signifie, en clair. Le corps de la fonction ne contient
// qu'un code d'erreur (`{ "error": "…" }`) : c'est le seul texte qui soit recopié.
async function refusalCode(response) {
  try {
    const body = await response.json();
    return typeof body?.error === 'string' ? body.error.slice(0, 64) : null;
  } catch {
    return null;
  }
}

function explain(code) {
  const known = ['stale', 'wrong_run', 'finished', 'wrong_transition', 'replay', 'invalid'];
  return known.includes(code) ? ` (${refusalText(code)})` : '';
}

async function main() {
  const mode = process.argv[2];
  if (!MODES.has(mode)) {
    console.error('Usage : node scripts/report-deploy-status.mjs building|result');
    process.exit(2);
  }
  const publicationId = normalizePublicationId(process.env.PUBLICATION_ID);
  if (!publicationId) {
    console.error("::error::PUBLICATION_ID absent ou invalide : chaque publication porte l'identifiant de sa demande (UUID v4).");
    process.exit(1);
  }

  const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.DEPLOY_STATUS_SECRET;
  if (!projectUrl || !secret) {
    // Sans le secret partagé, l'état ne peut pas être transmis : la publication s'arrête ici,
    // avant toute construction, plutôt que de mettre en ligne sans pouvoir le dire.
    console.error(`::error::NEXT_PUBLIC_SUPABASE_URL ou DEPLOY_STATUS_SECRET absent : l'état de publication ne peut pas être transmis à la fonction ${FUNCTION}. Publication arrêtée.`);
    process.exit(1);
  }
  if (new TextEncoder().encode(secret).length < 32) {
    console.error(`::error::DEPLOY_STATUS_SECRET trop court : la fonction ${FUNCTION} exige au moins 32 octets. Publication arrêtée.`);
    process.exit(1);
  }

  const payload = statusPayload(mode, process.env, await localBuildInfo());
  if (payload.status === 'success' && payload.cloudflare.deployment_id === null) {
    // Sans identifiant de déploiement, la fonction refuserait « success » et la publication
    // resterait « building » : on l'arrête ici, en le disant.
    console.error("::error::Mise en ligne confirmée sans identifiant du déploiement (DEPLOYMENT_ID absent ou malformé) : l'état « success » ne peut pas être transmis. Vérifier la sortie « pages-deployment-id » de l'étape d'envoi.");
    process.exit(1);
  }
  const service = await resolveServiceUrl(projectUrl);
  const safeFetch = await createSafeFetch([service.host], 15_000);
  const stop = (message) => {
    console.error(`::error::${message}`);
    process.exit(1);
  };
  const stuck = 'La publication reste dans son état précédent ; une demande restée « requested » libère la place 40 minutes après avoir été faite, une publication « building » ne se déverrouille pas d’elle-même.';

  let lastError = 'aucune tentative';
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      // Chaque tentative est un appel signé à part : nouvel horodatage, nouveau nonce.
      const body = JSON.stringify(payload);
      const signed = signedCallbackHeaders(secret, body);
      const response = await safeFetch(`${service.origin}/functions/v1/${FUNCTION}`, { method: 'POST', headers: signed.headers, body });
      if (response.ok) {
        log(`État « ${payload.status} » transmis à Supabase (publication ${publicationId}).`);
        return;
      }

      const code = await refusalCode(response);
      if (response.status === 404) stop(`La fonction ${FUNCTION} est introuvable (HTTP 404) : la publication s'arrête, rien n'est envoyé.`);
      if (response.status === 401) stop(`La fonction ${FUNCTION} a refusé la signature de l'appel « ${payload.status} » (HTTP 401${explain(code)}) : vérifier le secret partagé, l'horloge du runner et le journal des appels.`);
      if (response.status === 403) stop(`La fonction ${FUNCTION} a refusé l'appel « ${payload.status} » (HTTP 403${explain(code)}).`);
      if (response.status === 409) stop(`La fonction ${FUNCTION} a refusé l'état « ${payload.status} » (HTTP 409${explain(code)}). ${stuck}`);
      if (response.status === 413) stop(`Charge utile trop volumineuse pour la fonction ${FUNCTION} (16 Ko au maximum).`);
      if (code === 'publication_not_configured' || response.status === 503) stop(`La fonction ${FUNCTION} n'est pas configurée dans Supabase (DEPLOY_STATUS_SECRET absent ou trop court). ${stuck}`);
      if (response.status === 400) stop(`La fonction ${FUNCTION} a jugé la charge utile invalide (HTTP 400${explain(code)}) : la relance ne servirait à rien.`);
      if (code === 'state_unwritable' || response.status === 500) stop(`La fonction ${FUNCTION} n'a pas pu écrire l'état (HTTP 500${explain(code)}). ${stuck}`);
      if (response.status < 500) stop(`La fonction ${FUNCTION} a refusé l'état « ${payload.status} » (HTTP ${response.status}${explain(code)}).`);
      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    if (attempt < 3) await sleep(2000 * attempt);
  }

  stop(`Impossible de transmettre l'état « ${payload.status} » à la fonction ${FUNCTION} (${lastError}). ${stuck}`);
}

// Le script ne s'exécute que lancé directement : importé par les tests, il n'envoie rien.
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(`::error::Transmission de l'état impossible : ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
