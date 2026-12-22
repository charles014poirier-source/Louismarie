// Vérifie que le projet Supabase configuré dans `.env.local` est joignable et que la clé
// publique est acceptée. Ne lit ni ne crée aucune table.
//
// Utilisation : npm run check:supabase
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { readDotEnv, resolveServiceUrl } from './lib/service-url.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const TIMEOUT_MS = 15000;
// Table volontairement inexistante, utilisée seulement pour son code de réponse.
const PROBE_TABLE = 'verif_connexion';

async function request(url, key, route) {
  const startedAt = Date.now();
  const response = await fetch(new URL(route, url), {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return { status: response.status, ok: response.ok, ms: Date.now() - startedAt };
}

function report(label, { status, ok, ms }, failures) {
  console.log(`${ok ? 'RÉUSSI' : 'ÉCHEC '}  ${label} : HTTP ${status} (${ms} ms)`);
  if (!ok) failures.push(label);
}

async function main() {
  const env = { ...(await readDotEnv(path.join(ROOT, '.env.local'))), ...process.env };
  const rawUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!rawUrl || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL et NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY doivent être définies dans .env.local.');
  }

  const url = await resolveServiceUrl(rawUrl);
  console.log(`Projet Supabase : ${url.origin}\n`);

  const failures = [];

  report('Service d’authentification (/auth/v1/health)', await request(url, key, '/auth/v1/health'), failures);

  // Mêmes appels que depuis le site, avec le SDK installé.
  const supabase = createClient(url.href, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Lecture d'une table volontairement inexistante : elle ne crée rien, mais sa réponse
  // prouve que la requête atteint l'API REST et que la clé publique est acceptée
  // (une clé refusée donnerait « Invalid API key », HTTP 401).
  const probe = await supabase.from(PROBE_TABLE).select('id').limit(1);
  if (probe.error?.code === 'PGRST205') {
    console.log(`RÉUSSI  API REST, clé publique acceptée (/rest/v1/${PROBE_TABLE}) : HTTP ${probe.status}, table absente comme attendu`);
  } else if (!probe.error) {
    console.log(`RÉUSSI  API REST, clé publique acceptée (/rest/v1/${PROBE_TABLE}) : HTTP ${probe.status}`);
  } else {
    console.log(`ÉCHEC   API REST (/rest/v1/${PROBE_TABLE}) : HTTP ${probe.status ?? 'sans réponse'} ${probe.error.message}`);
    failures.push('API REST injoignable ou clé publique refusée');
  }

  const { data: buckets, error } = await supabase.storage.listBuckets();
  if (error) {
    const status = error.statusCode ?? 'sans statut';
    console.log(`ÉCHEC   Service Storage (SDK @supabase/supabase-js) : ${status} ${error.message}`);
    failures.push('service Storage injoignable ou clé publique refusée');
  } else {
    console.log(`RÉUSSI  Service Storage (SDK @supabase/supabase-js) : ${(buckets ?? []).length} bucket visible`);
  }

  console.log('');
  if (failures.length) {
    console.error(`Connexion invalide : ${failures.join(' ; ')}.`);
    process.exitCode = 1;
  } else {
    console.log('Connexion à Supabase validée.');
  }
}

main().catch((error) => {
  console.error(`Connexion impossible : ${error.message}`);
  process.exitCode = 1;
});
