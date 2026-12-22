// Tests de la chaîne de publication : npm test
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { deploymentState, exportedRoutes, servedBuild, until } from '../scripts/confirm-deployment.mjs';
import { failureDetail, safeDeployUrl } from '../scripts/report-deploy-status.mjs';
import {
  buildInfoProblems,
  classifyOutput,
  collectReferences,
  findSecrets,
  manifestFiles,
  SECRET_VARIABLES,
} from '../scripts/lib/public-output.mjs';

const ROOT = process.cwd();

const MANIFEST = {
  '/images/abc': { base: '/img/abc', width: 1600, height: 1000, widths: [480, 960] },
};

test('les chemins cités par les pages exportées sont reconnus, y compris dans la charge utile React', () => {
  const html = '<img src="/img/abc-960.webp" srcset="/img/abc-480.webp 480w, /img/abc-960.webp 960w">';
  const payload = `self.__next_f.push([1,"$L4","src":"/img/def-480.webp"])\n</script><script src="/ _next/static/x.js">`;
  const css = '.a{background:url(/img/fond%20bleu-640.webp)}';
  const found = collectReferences([html, payload, css]);
  assert.deepEqual([...found].sort(), ['/img/abc-480.webp', '/img/abc-960.webp', '/img/def-480.webp', '/img/fond bleu-640.webp']);
});

test('les chemins qui ne sont pas des fichiers ne comptent pas comme références', () => {
  assert.deepEqual([...collectReferences(['<a href="/admin/login">x</a><a href="/cinema">y</a>'])], []);
});

test('toutes les variantes du manifeste sont des fichiers du site', () => {
  assert.deepEqual([...manifestFiles(MANIFEST)].sort(), ['/img/abc-480.webp', '/img/abc-960.webp']);
  assert.deepEqual([...manifestFiles({})], []);
});

test('out/ ne garde que les pages, les fichiers du site et les médias cités', () => {
  const referenced = new Set([...manifestFiles(MANIFEST), '/images/portrait-mer.jpg']);
  const { kept, unreferenced } = classifyOutput(
    [
      '_next/static/chunks/main.js',
      'index.html',
      'admin/login.html',
      'index.txt',
      '_headers',
      'robots.txt',
      'build-info.json',
      'og.jpg',
      'img/abc-480.webp',
      'img/abc-960.webp',
      'images/portrait-mer.jpg',
      'img/stale.webp',
      'Image/original.jpg',
      'Images/Cinéma/affiche.jpg',
      'notes.md',
    ],
    referenced,
  );
  assert.deepEqual(kept, [
    '_next/static/chunks/main.js',
    'index.html',
    'admin/login.html',
    'index.txt',
    '_headers',
    'robots.txt',
    'build-info.json',
    'og.jpg',
    'img/abc-480.webp',
    'img/abc-960.webp',
    'images/portrait-mer.jpg',
  ]);
  assert.deepEqual(unreferenced, ['img/stale.webp', 'Image/original.jpg', 'Images/Cinéma/affiche.jpg', 'notes.md']);
});

test('un secret présent dans l’export est signalé par son nom, jamais par sa valeur', () => {
  const token = 'fh7Kq2PzX9wLm3NbT8yR4vC6dJ1sG5aHeU0o';
  const found = findSecrets(`fetch("https://x.invalid",{headers:{authorization:"Bearer ${token}"}})`, {
    secrets: { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: undefined, TOO_SHORT: 'abc' },
  });
  assert.deepEqual(found, ['CLOUDFLARE_API_TOKEN']);
  assert.equal(found.join().includes(token), false);
});

test('la clé « publishable » du site et les adresses e-mail ne déclenchent pas l’alarme', () => {
  const publishable = 'sb_publishable_Kq2PzX9wLm3NbT8yR4vC6dJ1sG5aHe';
  const text = `const k="${publishable}";const c="contact@exemple.fr";`;
  assert.deepEqual(findSecrets(text, { secrets: {}, public: [publishable] }), []);
  // Un compte « publisher » qui utiliserait l’adresse affichée sur le site n'est pas une fuite.
  assert.equal(SECRET_VARIABLES.some((name) => name.endsWith('_EMAIL')), false);
});

test('les jetons reconnaissables à leur forme sont signalés', () => {
  const cases = [
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
    'sb_secret_AbCdEfGhIjKlMnOpQrStUvWx',
    'sbp_4238eb1bf6d94d5a8fbc24a8c1e3b9d2',
    'ghp_16C7e42F292c6912E7710c838347Ae178B4a',
    '-----BEGIN RSA PRIVATE KEY-----',
  ];
  for (const text of cases) assert.equal(findSecrets(text, { secrets: {} }).length, 1, text.slice(0, 24));
  // Les valeurs conçues pour être publiques n'ont pas ces formes.
  assert.deepEqual(findSecrets('sb_publishable_Kq2PzX9wLm3Nb', { secrets: {} }), []);
});

test('la fiche d’identité du build doit exister, être récente et porter le bon commit', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const valid = { source: 'supabase', builtAt: '2026-12-16T11:40:00Z', commit: 'a'.repeat(40), contentHash: 'b'.repeat(64) };
  assert.deepEqual(buildInfoProblems(valid, { commit: 'a'.repeat(40), now }), []);
  assert.equal(buildInfoProblems(null, { now }).length, 1);
  assert.equal(buildInfoProblems({ ...valid, builtAt: '2026-12-15T11:40:00Z' }, { now }).length, 1);
  assert.equal(buildInfoProblems({ ...valid, contentHash: 'abc' }, { now }).length, 1);
  assert.equal(buildInfoProblems({ ...valid, commit: 'c'.repeat(40) }, { commit: 'a'.repeat(40), now }).length, 1);
  // Hors GitHub, le commit n’est pas imposé.
  assert.deepEqual(buildInfoProblems({ ...valid, commit: null }, { now }), []);
});

test('le résultat transmis dépend de la confirmation, pas du seul envoi des fichiers', () => {
  assert.match(failureDetail({ DEPLOY_RESULT: 'success', CONFIRM_RESULT: 'failure' }), /confirmée/);
  assert.match(failureDetail({ BUILD_RESULT: 'failure' }), /n’a pas pu être construit/);
  assert.match(failureDetail({ CHECK_RESULT: 'failure' }), /contrôle du site exporté/);
  assert.match(failureDetail({ DEPLOY_RESULT: 'failure' }), /Cloudflare/);
  assert.match(failureDetail({}), /interrompue/);
});

test('seule une adresse de déploiement Pages en https est retransmise', () => {
  assert.equal(safeDeployUrl('https://a1b2c3d4.louismarie.pages.dev/'), 'https://a1b2c3d4.louismarie.pages.dev');
  assert.equal(safeDeployUrl('http://a1b2c3d4.louismarie.pages.dev'), null);
  assert.equal(safeDeployUrl('https://louismarie.pages.dev.evil.invalid'), null);
  assert.equal(safeDeployUrl('https://user:pw@a1b2c3d4.louismarie.pages.dev'), null);
  assert.equal(safeDeployUrl('pas une adresse'), null);
});

test('le workflow ne se déclenche pas après un push, et n’utilise que des actions figées', async () => {
  const workflow = await readFile(path.join(ROOT, '.github/workflows/publish.yml'), 'utf8');
  const triggers = workflow.slice(workflow.indexOf('\non:'), workflow.indexOf('\npermissions:'));
  assert.equal(/\bpush:/.test(triggers), false);
  assert.match(triggers, /workflow_dispatch:/);
  assert.match(triggers, /publication_id:/);
  for (const match of workflow.matchAll(/uses:\s*(\S+)/g)) {
    assert.match(match[1], /^[^@]+@[0-9a-f]{40}$/, match[1]);
  }
  assert.match(workflow, /permissions:\s*\n\s*contents: read/);
  assert.equal(workflow.includes('cancel-in-progress: false'), true);
});

// Réponse de l'API Cloudflare, telle que `deploymentState` la lit.
type FakeResponse = { ok: boolean; status: number; json: () => Promise<unknown> };
type FakeFetch = (url?: string, init?: { headers?: Record<string, string> }) => Promise<FakeResponse>;

function apiReply(result: unknown): FakeResponse {
  return { ok: true, status: 200, json: async () => ({ success: true, errors: [], result }) };
}

const DEPLOYMENT = {
  environment: 'production',
  url: 'https://a1b2c3d4.louismarie.pages.dev',
  latest_stage: { name: 'deploy', status: 'success' },
  deployment_trigger: { type: 'upload', metadata: { branch: 'main', commit_hash: 'a'.repeat(40) } },
};
// Identifiant complet du déploiement (UUID), tel que l'étape d'envoi le transmet.
const DEPLOYMENT_ARGS = { accountId: '0'.repeat(32), project: 'louismarie', deploymentId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d', token: 'jeton-secret', commit: 'a'.repeat(40) };

test('un déploiement n’est reconnu que réussi, en production et pour ce commit', async () => {
  const calls: Array<[string | undefined, string | undefined]> = [];
  const record: FakeFetch = async (url, init) => {
    calls.push([url, init?.headers?.authorization]);
    return apiReply(DEPLOYMENT);
  };
  assert.equal(await deploymentState(record, DEPLOYMENT_ARGS), DEPLOYMENT);
  // Le jeton n’est envoyé qu’à l’API Cloudflare, sur l’adresse exacte du déploiement.
  assert.deepEqual(calls, [[
    `https://api.cloudflare.com/client/v4/accounts/${'0'.repeat(32)}/pages/projects/louismarie/deployments/a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d`,
    'Bearer jeton-secret',
  ]]);

  const failing = async () => apiReply({ ...DEPLOYMENT, latest_stage: { status: 'failure' } });
  await assert.rejects(deploymentState(failing, DEPLOYMENT_ARGS), /« failure »/);
  const preview = async () => apiReply({ ...DEPLOYMENT, environment: 'preview' });
  await assert.rejects(deploymentState(preview, DEPLOYMENT_ARGS), /production/);
  const mismatched = async () => apiReply({ ...DEPLOYMENT, deployment_trigger: { metadata: { commit_hash: 'b'.repeat(40) } } });
  await assert.rejects(deploymentState(mismatched, DEPLOYMENT_ARGS), /commit/);
  // Terminé sans erreur, mais pas encore : on attend.
  const running = async () => apiReply({ ...DEPLOYMENT, latest_stage: { status: 'active' } });
  assert.equal(await deploymentState(running, DEPLOYMENT_ARGS), null);
});

test('le build servi n’est reconnu que si son empreinte est identique à celle du build', async () => {
  const hash = 'a'.repeat(64);
  const expected = { contentHash: hash };
  const same: FakeFetch = async () => ({ ok: true, status: 200, json: async () => ({ contentHash: hash }) });
  const asked: Array<string | undefined> = [];
  const recording: FakeFetch = async (url) => {
    asked.push(url);
    return same();
  };
  assert.deepEqual(await servedBuild(recording, 'https://a1b2c3d4.louismarie.pages.dev', expected), { contentHash: hash });
  assert.deepEqual(asked, [`https://a1b2c3d4.louismarie.pages.dev/build-info.json?v=${hash}`]);
  // L'ancienne version encore en ligne, une erreur réseau ou un serveur en panne : pas de confirmation.
  assert.equal(await servedBuild(same, 'https://a1b2c3d4.louismarie.pages.dev', { contentHash: 'b'.repeat(64) }), null);
  assert.equal(await servedBuild(async () => { throw new Error('réseau'); }, 'https://a1b2c3d4.louismarie.pages.dev', expected), null);
  assert.equal(await servedBuild(async () => ({ ok: false, status: 500, json: async () => ({}) }), 'https://a1b2c3d4.louismarie.pages.dev', expected), null);
});

test('on réessaie jusqu’à obtention, puis on abandonne en citant la dernière erreur', async () => {
  let calls = 0;
  assert.equal(await until('essai', 1_000, async () => (calls += 1) < 3 ? null : 'ok', 1), 'ok');
  assert.equal(calls, 3);
  await assert.rejects(until('essai', 30, async () => { throw new Error('HTTP 502'); }, 5), /HTTP 502/);
  await assert.rejects(until('essai', 30, async () => null, 5), /délai dépassé/);
});

test('chaque page exportée est vérifiée sur le site public à sa propre adresse', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'lma-routes-'));
  try {
    await mkdir(path.join(dir, 'admin/login'), { recursive: true });
    for (const file of ['index.html', 'cinema.html', '404.html', 'index.txt', 'admin.html', 'admin/login.html', 'admin/index.txt']) {
      await writeFile(path.join(dir, file), '<html></html>');
    }
    assert.deepEqual(await exportedRoutes(dir), ['/', '/admin', '/admin/login', '/cinema']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
