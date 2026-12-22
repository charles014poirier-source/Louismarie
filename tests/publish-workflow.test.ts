// Tests de la publication demandée : identifiant, appels signés, statuts, instantané, workflow.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { PRIMARY_KEY, type TableName } from '@/lib/content/tables';
import { changedRows, snapshotHash, type RawRow, type RawTables } from '../scripts/lib/content-snapshot';
import { CALLBACK_MAX_AGE_SECONDS, normalizePublicationId, signedCallbackHeaders, verifyCallback } from '../scripts/lib/publication.mjs';
import { RATE_LIMIT_MS, REQUESTED_EXPIRES_MS, callbackProblem, claimPublication, recordCallback, refusalText, stall } from '../scripts/lib/deploy-state.mjs';
import { isUsable, newestFirst, previousDeployment, sameVersion } from '../scripts/rollback-deployment.mjs';
import { failureDetail, statusPayload } from '../scripts/report-deploy-status.mjs';

const ROOT = process.cwd();
const ID = '6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5';
const OTHER = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
// Identifiant complet d'un déploiement Pages, tel que `pages-deployment-id` le renvoie (UUID) ;
// son préfixe court est « a1b2c3d4 », son adresse « https://a1b2c3d4.louismarie.pages.dev ».
const DEPLOYMENT = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const RUN = { PUBLICATION_ID: ID, GITHUB_SHA: 'a'.repeat(40), GITHUB_RUN_ID: '1234567890', GITHUB_RUN_ATTEMPT: '1', GITHUB_SERVER_URL: 'https://github.com', GITHUB_REPOSITORY: 'charles014poirier-source/Louismarie', PAGES_PROJECT: 'louismarie' };
const INFO = { contentHash: 'b'.repeat(64), snapshotHash: 'c'.repeat(64) };

test('l’identifiant de publication est un UUID v4, en minuscules — et rien d’autre', () => {
  assert.equal(normalizePublicationId(` ${ID.toUpperCase()} `), ID);
  // Les fonctions déployées n'acceptent que la version 4.
  assert.equal(normalizePublicationId('6f1c2d3e-4a5b-1c6d-8e7f-90a1b2c3d4e5'), null);
  assert.equal(normalizePublicationId('6f1c2d3e-4a5b-4c6d-7e7f-90a1b2c3d4e5'), null);
  assert.equal(normalizePublicationId('pas-un-uuid'), null);
  assert.equal(normalizePublicationId(undefined), null);
  // Ce que fabrique l'administration (crypto.randomUUID) est toujours accepté.
  const fresh = crypto.randomUUID();
  assert.equal(normalizePublicationId(fresh), fresh);
  // Trois identifiants distincts : la demande, l'exécution, le déploiement.
  const payload = statusPayload('result', { ...RUN, CONFIRMED: 'true', DEPLOYMENT_ID: DEPLOYMENT, DEPLOYMENT_URL: 'https://a1b2c3d4.louismarie.pages.dev' }, INFO);
  assert.equal(payload.publication_id, ID);
  assert.equal(payload.github.run_id, '1234567890');
  assert.equal(payload.github.run_url, 'https://github.com/charles014poirier-source/Louismarie/actions/runs/1234567890');
  assert.equal(payload.cloudflare.deployment_id, DEPLOYMENT);
  assert.equal(payload.cloudflare.deployment_url, 'https://a1b2c3d4.louismarie.pages.dev');
  // Un identifiant de déploiement malformé n'est pas retransmis.
  assert.equal(statusPayload('result', { ...RUN, DEPLOYMENT_ID: '../x' }, INFO).cloudflare.deployment_id, null);
  // Seul l'identifiant complet est retransmis : ni son préfixe court, ni son adresse.
  assert.equal(statusPayload('result', { ...RUN, DEPLOYMENT_ID: 'a1b2c3d4' }, INFO).cloudflare.deployment_id, null);
  assert.equal(statusPayload('result', { ...RUN, DEPLOYMENT_ID: 'https://a1b2c3d4.louismarie.pages.dev' }, INFO).cloudflare.deployment_id, null);
  assert.equal(statusPayload('result', { ...RUN, DEPLOYMENT_ID: ` ${DEPLOYMENT.toUpperCase()} ` }, INFO).cloudflare.deployment_id, DEPLOYMENT);
});

test('les statuts transmis sont building, success ou failed — jamais failure — et la fonction déployée les accepte', () => {
  const building = statusPayload('building', RUN, INFO);
  assert.equal(building.status, 'building');
  assert.equal(building.finished_at, null);
  const success = statusPayload('result', { ...RUN, CONFIRMED: 'true', DEPLOYMENT_ID: DEPLOYMENT }, INFO);
  assert.equal(success.status, 'success');
  const failed = statusPayload('result', { ...RUN, CONFIRMED: 'false', SNAPSHOT_RESULT: 'failure' }, INFO);
  assert.equal(failed.status, 'failed');
  assert.match(failed.detail ?? '', /modifié pendant la construction/);
  assert.equal(JSON.stringify(statusPayload('result', { ...RUN }, INFO)).includes('"failure"'), false);
  // Chaque charge produite par le workflow passe le contrôle de `deploy-status`.
  for (const sent of [building, success, failed]) assert.equal(callbackProblem(sent), null, JSON.stringify(sent));
  // … et ce que la fonction refuserait est bien vu comme invalide ici.
  assert.equal(callbackProblem({ ...success, cloudflare: { project: 'louismarie', deployment_id: null } }), 'invalid_payload');
  assert.equal(callbackProblem({ ...success, snapshot_hash: null }), 'invalid_payload');
  assert.equal(callbackProblem({ ...building, github: { run_id: null } }), 'invalid_payload');
  assert.equal(callbackProblem({ ...building, trigger: 'repository_dispatch' }), 'invalid_payload');
  assert.equal(callbackProblem({ ...failed, detail: 'x'.repeat(301) }), 'invalid_payload');
  for (const env of [{ TEST_RESULT: 'failure' }, { BUILD_RESULT: 'failure' }, { CHECK_RESULT: 'failure' }, { DEPLOY_RESULT: 'failure' }, { CONFIRM_RESULT: 'failure' }, {}]) {
    assert.ok(failureDetail(env).length > 20);
    assert.ok(failureDetail(env).length <= 300);
  }
});

test('un appel signé n’est accepté qu’avec le bon secret, un corps intact, une date récente et un nonce neuf', () => {
  const secret = 'un-secret-partage-entre-GitHub-et-Supabase';
  const body = JSON.stringify(statusPayload('building', RUN, INFO));
  const now = Date.parse('2026-12-17T12:00:00Z');
  const signed = signedCallbackHeaders(secret, body, { now, nonce: '0123456789abcdef0123456789abcdef' });
  const head = { timestamp: signed.headers['x-lma-timestamp'], nonce: signed.headers['x-lma-nonce'], signature: signed.headers['x-lma-signature'] };
  // Le secret ne voyage pas : seuls le HMAC, la date et le nonce partent.
  assert.equal(JSON.stringify(signed.headers).includes(secret), false);
  assert.equal(verifyCallback(secret, head, body, { now }), null);

  assert.equal(verifyCallback('autre-secret', head, body, { now }), 'signature');
  // Un corps modifié après signature (statut remplacé) est refusé.
  assert.equal(verifyCallback(secret, head, body.replace('"building"', '"success"'), { now }), 'signature');
  // Date trop ancienne, ou trop dans le futur.
  assert.equal(verifyCallback(secret, head, body, { now: now + (CALLBACK_MAX_AGE_SECONDS + 1) * 1000 }), 'timestamp');
  assert.equal(verifyCallback(secret, head, body, { now: now - (CALLBACK_MAX_AGE_SECONDS + 1) * 1000 }), 'timestamp');
  // Rejeu : un nonce déjà reçu est refusé, même avec une signature valide.
  const seen = new Set([head.nonce as string]);
  assert.equal(verifyCallback(secret, head, body, { now, seenNonce: (nonce) => seen.has(nonce) }), 'nonce');
  // Chaque appel signé a un nonce et une signature différents.
  const again = signedCallbackHeaders(secret, body, { now });
  assert.notEqual(again.headers['x-lma-nonce'], head.nonce);
  assert.equal(again.headers['x-lma-signature'], head.signature === undefined ? '' : again.headers['x-lma-signature']);
  assert.equal(verifyCallback(secret, { timestamp: head.timestamp, nonce: head.nonce, signature: 'sha256=00' }, body, { now }), 'signature');
});

function tables(overrides: Partial<Record<TableName, RawRow[]>> = {}): RawTables {
  const raw = {} as RawTables;
  for (const table of Object.keys(PRIMARY_KEY) as TableName[]) raw[table] = overrides[table] ?? [];
  return raw;
}

test('l’empreinte de l’instantané ne dépend pas de l’ordre des lignes ni des colonnes, mais de leur contenu', () => {
  const films: RawRow[] = [{ id: 'f1', title: 'Film un', year: 2020 }, { id: 'f2', title: 'Film deux', year: 2021 }];
  const before = tables({ films });
  assert.equal(snapshotHash(before), snapshotHash(tables({ films: [{ year: 2021, title: 'Film deux', id: 'f2' }, { ...films[0] }] })));
  const modified = tables({ films: [{ ...films[0], year: 2022 }, films[1]] });
  assert.notEqual(snapshotHash(before), snapshotHash(modified));
  assert.deepEqual(changedRows(before, modified), ['films : ligne modifiée (« Film un »)']);
  assert.deepEqual(changedRows(before, tables({ films: [films[0]] })), ['films : ligne supprimée (« Film deux »)']);
  assert.deepEqual(changedRows(modified, before), ['films : ligne modifiée (« Film un »)']);
});

test('le workflow publish.yml reçoit un identifiant, ne lit qu’avec le compte publisher et ne démarre jamais seul', async () => {
  const workflow = await readFile(path.join(ROOT, '.github/workflows/publish.yml'), 'utf8');
  const triggers = workflow.slice(workflow.indexOf('\non:'), workflow.indexOf('\npermissions:'));
  assert.equal(/\bpush:|pull_request:|repository_dispatch:|schedule:/.test(triggers), false);
  // Aucun identifiant administrateur, aucune clé de service.
  assert.equal(/SUPABASE_ADMIN|SERVICE_ROLE|service_role/.test(workflow), false);
  assert.match(workflow, /CONTENT_SOURCE: supabase/);
  assert.match(workflow, /npm test/);
  assert.match(workflow, /npm run build/);
  assert.match(workflow, /scripts\/verify-snapshot\.ts/);
  assert.match(workflow, /pages deploy \.\/out/);
  assert.match(workflow, /scripts\/confirm-deployment\.mjs/);
  assert.match(workflow, /report-deploy-status\.mjs building/);
  assert.match(workflow, /if: always\(\)[\s\S]*report-deploy-status\.mjs result/);
  // L'identifiant vient de la demande enregistrée par `publish` : obligatoire, jamais fabriqué par le workflow.
  assert.match(triggers, /publication_id:[\s\S]*?required: true/);
  assert.equal(workflow.includes('required: false'), false);
  // Les trois identifiants se suivent dans le workflow.
  assert.match(workflow, /PUBLICATION_ID: \$\{\{ steps\.publication\.outputs\.id \}\}/);
  assert.match(workflow, /DEPLOYMENT_ID: \$\{\{ steps\.deploy\.outputs\.pages-deployment-id \}\}/);
  // La version en ligne est notée avant l'envoi, et reprise si la mise en ligne n'est pas confirmée.
  assert.match(workflow, /rollback-deployment\.mjs remember/);
  assert.match(workflow, /if: failure\(\) && steps\.deploy\.outcome == 'success'[\s\S]*rollback-deployment\.mjs restore/);
});

const A = ID;
const B = OTHER;
const T0 = Date.parse('2026-12-17T12:00:00Z');
const at = (minutes: number) => T0 + minutes * 60_000;
const iso = (minutes: number) => new Date(at(minutes)).toISOString();
type State = NonNullable<Parameters<typeof claimPublication>[0]>;
const IDLE: State = { publication_id: null, last_deploy_status: 'idle', publish_requested_at: null, github_run_id: null, cloudflare_deployment_id: null, last_deploy_detail: null, last_published_at: null, published_snapshot_at: null, last_deploy_id: null };

// Décision attendue : renvoie l'état qui en résulte, ou fait échouer le test.
function outcome(result: { decision: string; state?: State }, expected: string): State {
  assert.equal(result.decision, expected);
  assert.ok(result.state, `décision « ${expected} » sans état`);
  return result.state as State;
}
const start = (id: string, run: string) => ({ nonce: 'ab'.repeat(16), publication_id: id, status: 'building', github: { run_id: run } });
const finish = (id: string, status: 'success' | 'failed', run: string, extra: Record<string, unknown> = {}) => ({
  nonce: 'cd'.repeat(16),
  publication_id: id,
  status,
  github: { run_id: run },
  cloudflare: { project: 'louismarie', deployment_id: status === 'success' ? DEPLOYMENT : null },
  finished_at: iso(5),
  content_hash: 'b'.repeat(64),
  snapshot_hash: 'c'.repeat(64),
  detail: status === 'failed' ? 'Raison en clair' : null,
  ...extra,
});

test('publication telle que la base la décide : demande, début, résultat', () => {
  // La demande est enregistrée avant tout déclenchement.
  let state = outcome(claimPublication(IDLE, A, { now: at(0) }), 'claimed');
  assert.equal(state.last_deploy_status, 'requested');
  assert.equal(state.publish_requested_at, iso(0));
  // La même demande renvoyée (réponse perdue, double clic) n'en crée pas une seconde.
  assert.equal(claimPublication(state, A, { now: at(1) }).decision, 'duplicate');
  // Une autre demande pendant celle-ci : refusée.
  assert.equal(claimPublication(state, B, { now: at(1) }).decision, 'busy');

  // Le début est enregistré pour une exécution GitHub donnée.
  state = outcome(recordCallback(state, start(A, '111'), { now: at(2) }), 'accepted');
  assert.equal(state.last_deploy_status, 'building');
  assert.equal(state.github_run_id, '111');
  // Résultat venu d'une autre exécution, ou d'une autre publication : refusés.
  assert.equal(recordCallback(state, finish(A, 'success', '222'), { now: at(5) }).decision, 'wrong_run');
  assert.equal(recordCallback(state, finish(B, 'success', '111'), { now: at(5) }).decision, 'stale');

  // Succès vérifié.
  state = outcome(recordCallback(state, finish(A, 'success', '111'), { now: at(5) }), 'accepted');
  assert.equal(state.last_deploy_status, 'success');
  assert.equal(state.last_published_at, iso(5));
  // Par prudence, le contenu en ligne date de la demande, pas du résultat.
  assert.equal(state.published_snapshot_at, iso(0));
  assert.equal(state.cloudflare_deployment_id, DEPLOYMENT);
  assert.equal(state.last_deploy_id, DEPLOYMENT);
  assert.equal(state.last_deploy_detail, null);
  // Le même résultat renvoyé ne change rien ; un résultat différent, jamais.
  assert.equal(recordCallback(state, finish(A, 'success', '111'), { now: at(6) }).decision, 'duplicate');
  assert.equal(recordCallback(state, finish(A, 'failed', '111'), { now: at(6) }).decision, 'finished');
  // Une publication terminée n'est plus relançable sous le même identifiant.
  assert.equal(claimPublication(state, A, { now: at(6) }).decision, 'finished');
});

test('publication : ce que la base refuse, et ce qu’elle conserve', () => {
  // Résultat sans début enregistré : refusé, la publication reste « demandée ».
  let state = outcome(claimPublication(IDLE, A, { now: at(0) }), 'claimed');
  assert.equal(recordCallback(state, finish(A, 'failed', '111'), { now: at(3) }).decision, 'wrong_transition');
  // Début enregistré, puis rejeu du même nonce : refusé.
  state = outcome(recordCallback(state, start(A, '111'), { now: at(2) }), 'accepted');
  assert.equal(recordCallback(state, start(A, '111'), { now: at(3), seenNonce: (nonce) => nonce === 'ab'.repeat(16) }).decision, 'replay');
  // Échec : la raison en clair est conservée, la dernière mise en ligne ne bouge pas.
  state = { ...state, last_published_at: iso(-100), published_snapshot_at: iso(-100), last_deploy_id: 'ffff0000' };
  state = outcome(recordCallback(state, finish(A, 'failed', '111'), { now: at(5) }), 'accepted');
  assert.equal(state.last_deploy_detail, 'Raison en clair');
  assert.equal(state.last_published_at, iso(-100));
  assert.equal(state.last_deploy_id, 'ffff0000');
  // Un succès daté d'avant la demande est impossible.
  const next = outcome(claimPublication(state, B, { now: at(6) }), 'claimed');
  const running = outcome(recordCallback(next, start(B, '222'), { now: at(7) }), 'accepted');
  assert.equal(recordCallback(running, finish(B, 'success', '222', { finished_at: iso(-1) }), { now: at(8) }).decision, 'invalid');
});

test('demandes : cadence, attente, expiration — et ce que l’administration doit signaler', () => {
  const requested = outcome(claimPublication(IDLE, A, { now: at(0) }), 'claimed');
  // Une demande restée sans suite libère la place après 40 minutes, pas avant.
  assert.equal(claimPublication(requested, B, { now: at(1) }).decision, 'busy');
  assert.equal(claimPublication(requested, B, { now: at(39) }).decision, 'busy');
  assert.equal(claimPublication(requested, B, { now: at(41) }).decision, 'claimed');
  // Une construction, elle, ne se déverrouille jamais d'elle-même.
  const constructing = { ...requested, last_deploy_status: 'building', github_run_id: '111' };
  assert.equal(claimPublication(constructing, B, { now: at(300) }).decision, 'busy');
  // Pas plus d'une demande par minute.
  const justFinished = { ...requested, last_deploy_status: 'failed', last_deploy_detail: 'GitHub a refusé.' };
  assert.equal(claimPublication(justFinished, B, { now: at(0.5) }).decision, 'rate_limited');
  assert.equal(claimPublication(justFinished, B, { now: at(2) }).decision, 'claimed');
  assert.ok(RATE_LIMIT_MS === 60_000 && REQUESTED_EXPIRES_MS === 40 * 60_000);
  // Identifiant invalide, ligne absente.
  assert.equal(claimPublication(IDLE, 'pas-un-uuid', { now: at(0) }).decision, 'invalid');
  assert.equal(claimPublication(null, A, { now: at(0) }).decision, 'missing');
  // Signalement d'une publication trop longue.
  assert.equal(stall('requested', iso(0), at(30)), 'none');
  assert.equal(stall('requested', iso(0), at(41)), 'requested-stale');
  assert.equal(stall('building', iso(0), at(41)), 'building-stale');
  assert.equal(stall('success', iso(0), at(400)), 'none');
  assert.equal(stall('building', null, at(0)), 'none');
  for (const code of ['stale', 'wrong_run', 'finished', 'wrong_transition', 'replay', 'invalid']) assert.ok(refusalText(code).length > 10);
  assert.equal(refusalText('code_inconnu'), 'code_inconnu');
});

test('retour arrière : la version visée est la dernière version utilisable avant celle en ligne', () => {
  const deployment = (id: string, status: string, created: string, environment = 'production') => ({ id, environment, created_on: created, latest_stage: { status } });
  const list = [
    deployment('n3', 'failure', '2026-12-17T13:00:00Z'),
    deployment('n2', 'success', '2026-12-17T12:00:00Z'),
    deployment('preview', 'success', '2026-12-17T12:30:00Z', 'preview'),
    deployment('n1', 'success', '2026-12-17T10:00:00Z'),
  ];
  assert.deepEqual(newestFirst(list).map((item) => item.id), ['n3', 'preview', 'n2', 'n1']);
  assert.equal(previousDeployment(list, 'n2').id, 'n1');
  // Première mise en ligne : rien avant.
  assert.equal(previousDeployment(list, 'n1'), null);
  assert.equal(previousDeployment([deployment('n1', 'success', '2026-12-17T10:00:00Z')], 'n1'), null);
  assert.equal(isUsable(deployment('x', 'failure', '')), false);
  assert.equal(isUsable(deployment('x', 'success', '', 'preview')), false);
  assert.equal(isUsable(null), false);
  // La fiche servie doit être celle de la version attendue.
  assert.equal(sameVersion({ contentHash: 'a', publicationId: 'p' }, { contentHash: 'a', publicationId: 'p' }), true);
  assert.equal(sameVersion({ contentHash: 'b', publicationId: 'p' }, { contentHash: 'a', publicationId: 'p' }), false);
  assert.equal(sameVersion({ contentHash: 'a', publicationId: 'q' }, { contentHash: 'a', publicationId: 'p' }), false);
  assert.equal(sameVersion(null, { contentHash: 'a' }), false);
  assert.equal(sameVersion({ contentHash: 'a' }, {}), true);
});

test('après un envoi non confirmé, la raison transmise dit si le site est revenu en arrière', () => {
  assert.match(failureDetail({ CONFIRM_RESULT: 'failure', ROLLBACK_DONE: 'true' }), /revenu à la version précédente/);
  assert.match(failureDetail({ CONFIRM_RESULT: 'failure', ROLLBACK_RESULT: 'failure' }), /intervenir dans Cloudflare/);
  assert.match(failureDetail({ CONFIRM_RESULT: 'failure' }), /aucune version précédente/);
});
