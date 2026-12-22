// Tests de non-régression : identifiants d'une mise en ligne Pages et adresse publique du site.
// Valeurs aux formats réels (sorties de cloudflare/wrangler-action v4.1.3, réponses de l'API
// Cloudflare), valeurs absentes, valeurs invalides.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { deploymentPrefix, deploymentUrlFor, normalizeDeploymentId, requireDeploymentId } from '../scripts/lib/deployment.mjs';
import { callbackProblem } from '../scripts/lib/deploy-state.mjs';
import { statusPayload } from '../scripts/report-deploy-status.mjs';
import { liveDeployment, previousDeployment } from '../scripts/rollback-deployment.mjs';
import { resolveSiteUrl } from '../lib/site-url.mjs';

// Format réel d'un déploiement : identifiant complet (UUID), préfixe court, adresse.
const ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const PREFIX = ID.slice(0, 8);
const ADDRESS = `https://${PREFIX}.louismarie.pages.dev`;
const PROJECT = 'louismarie';
const FROM_SEND_STEP = '${{ steps.deploy.outputs.pages-deployment-id }}';

test('la valeur transmise par l’étape d’envoi — l’identifiant complet — est acceptée et normalisée', () => {
  assert.equal(requireDeploymentId(ID), ID);
  assert.equal(requireDeploymentId(`  ${ID.toUpperCase()}  `), ID);
  assert.equal(normalizeDeploymentId(ID), ID);
  assert.equal(normalizeDeploymentId(ID.toUpperCase()), ID);
  assert.equal(deploymentPrefix(ID), PREFIX);
});

test('une valeur absente est refusée en le disant, jamais remplacée', () => {
  for (const absent of ['', '   ', undefined, null]) {
    assert.throws(() => requireDeploymentId(absent), /absent/, String(absent));
    assert.equal(normalizeDeploymentId(absent), null);
  }
  assert.equal(deploymentPrefix(undefined), null);
});

test('le préfixe court, l’adresse du déploiement et les valeurs malformées ne passent pas pour l’identifiant', () => {
  assert.throws(() => requireDeploymentId(PREFIX), /préfixe court/);
  assert.throws(() => requireDeploymentId(ADDRESS), /adresse/);
  assert.throws(() => requireDeploymentId('../x'), /UUID/);
  assert.throws(() => requireDeploymentId(`${ID}\n${ID}`), /UUID/);
  for (const bad of [PREFIX, ADDRESS, '../x', `${ID}${ID}`, ID.slice(0, 35), `z${ID.slice(1)}`]) {
    assert.equal(normalizeDeploymentId(bad), null, bad);
  }
});

test('l’adresse du déploiement est acceptée seulement si elle porte le préfixe de son identifiant, sur le domaine du projet', () => {
  assert.equal(deploymentUrlFor(ID, ADDRESS, PROJECT), ADDRESS);
  assert.equal(deploymentUrlFor(ID, `${ADDRESS}/`, PROJECT), ADDRESS);
  assert.equal(deploymentUrlFor(ID.toUpperCase(), ADDRESS, PROJECT), ADDRESS);
  const refused: Array<[string, string]> = [
    ['un autre déploiement', 'https://48e130a5.louismarie.pages.dev'],
    ['un autre projet', `https://${PREFIX}.autre.pages.dev`],
    ['un domaine qui imite', `${ADDRESS}.exemple.fr`],
    ['un sous-chemin', `https://exemple.fr/${PREFIX}`],
    ['en http', `http://${PREFIX}.louismarie.pages.dev`],
    ['avec identifiant', `https://user:pw@${PREFIX}.louismarie.pages.dev`],
    ['avec un port', `${ADDRESS}:8443`],
    ['avec une requête', `${ADDRESS}?x=1`],
    ['un texte', 'pas-une-adresse'],
  ];
  for (const [label, address] of refused) {
    assert.equal(deploymentUrlFor(ID, address, PROJECT), null, label);
  }
  // Sans identifiant complet, aucune adresse n'est déclarée conforme.
  assert.equal(deploymentUrlFor(PREFIX, ADDRESS, PROJECT), null);
  assert.equal(deploymentUrlFor(undefined, ADDRESS, PROJECT), null);
  assert.equal(deploymentUrlFor(ID, undefined, PROJECT), null);
});

test('le workflow tient chaque identifiant à sa place', async () => {
  const workflow = await readFile(path.join(process.cwd(), '.github/workflows/publish.yml'), 'utf8');
  // L'identifiant du déploiement vient toujours de la sortie de l'étape d'envoi : pour la
  // confirmation comme pour le résultat. Jamais de la liste des déploiements, jamais de l'adresse.
  const mappings = [...workflow.matchAll(/^\s*DEPLOYMENT_ID: (.+)$/gm)].map((match) => match[1].trim());
  assert.deepEqual(mappings, [FROM_SEND_STEP, FROM_SEND_STEP]);
  // L'identifiant de publication, lui, vient de la demande enregistrée par la fonction `publish`.
  assert.match(workflow, /PUBLICATION_ID: \$\{\{ steps\.publication\.outputs\.id \}\}/);
  // L'adresse du déploiement n'est transmise qu'à l'étape de résultat, comme information.
  assert.match(workflow, /DEPLOYMENT_URL: \$\{\{ steps\.deploy\.outputs\.deployment-url \}\}/);
});

test('sans identifiant complet, un succès serait refusé par la fonction : il n’est donc pas transmis', () => {
  const run = { PUBLICATION_ID: '6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5', GITHUB_RUN_ID: '51178421960', GITHUB_SHA: 'a'.repeat(40) };
  const hashes = { contentHash: 'b'.repeat(64), snapshotHash: 'c'.repeat(64) };
  for (const value of [PREFIX, ADDRESS, undefined]) {
    const sent = statusPayload('result', { ...run, CONFIRMED: 'true', DEPLOYMENT_ID: value }, hashes);
    assert.equal(sent.status, 'success');
    assert.equal(sent.cloudflare.deployment_id, null, String(value));
    assert.equal(callbackProblem(sent), 'invalid_payload', String(value));
  }
  const complete = statusPayload('result', { ...run, CONFIRMED: 'true', DEPLOYMENT_ID: ID }, hashes);
  assert.equal(complete.cloudflare.deployment_id, ID);
  assert.equal(callbackProblem(complete), null);
});

test('la version en ligne est le déploiement canonique, pas le dernier réussi de la liste', () => {
  const ok = (id: string, created_on: string) => ({ id, created_on, environment: 'production', latest_stage: { name: 'deploy', status: 'success' } });
  // Situation réelle du 22 décembre 2026 : un envoi retiré par le retour arrière reste, dans
  // la liste, le déploiement réussi le plus récent ; le site sert celui de la veille.
  const retired = ok(ID, '2026-12-22T21:51:00Z');
  const live = ok('48e130a5-7520-4ef6-8991-ddc6b32d760e', '2026-12-21T17:15:00Z');
  const older = ok('f6329135-26c7-4666-8420-ae897244b47b', '2026-05-14T20:53:00Z');
  const list = [retired, live, older];
  assert.equal(liveDeployment(live, list), live);
  // Sans canonique utilisable : le dernier réussi, comme avant.
  assert.equal(liveDeployment(null, list), retired);
  assert.equal(liveDeployment({ ...live, latest_stage: { name: 'deploy', status: 'failure' } }, list), retired);
  assert.equal(liveDeployment(null, []), null);
  // La version « précédente » de la version en ligne est donc la bonne.
  assert.equal(previousDeployment(list, live.id), older);
});

test('l’adresse publique du site retombe sur celle du contenu quand la variable est vide', () => {
  const content = 'https://louismarie.pages.dev/';
  for (const blank of ['', '   ', undefined]) {
    assert.equal(resolveSiteUrl(blank, content), 'https://louismarie.pages.dev', String(blank));
  }
  assert.equal(resolveSiteUrl('https://exemple.fr///', content), 'https://exemple.fr');
  assert.equal(resolveSiteUrl('  https://exemple.fr  ', content), 'https://exemple.fr');
});

test('une adresse publique invalide est refusée avec un message clair, pas une erreur interne', () => {
  for (const invalid of ['louismarie.pages.dev', 'javascript:alert(1)', 'https://user:pw@exemple.fr', 'pas une adresse']) {
    assert.throws(() => resolveSiteUrl(invalid, 'https://louismarie.pages.dev'), /NEXT_PUBLIC_SITE_URL/, invalid);
  }
  assert.throws(() => resolveSiteUrl('', 'louismarie.pages.dev'), /contenu/);
  assert.throws(() => resolveSiteUrl('', ''), /introuvable/);
});
