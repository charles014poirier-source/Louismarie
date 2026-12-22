// Client Supabase des scripts exécutés côté serveur (build, migration).
//
// Trois garde-fous, applicables à chaque requête : l'adresse du service est contrôlée avant
// tout envoi (https, domaine Supabase, pas d'adresse privée), les requêtes n'acceptent que
// cet hôte et ne suivent aucune redirection, et les échanges passent par le SDK, donc par
// des requêtes à paramètres liés.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase.generated';
import { createGuardedFetch } from './guarded-fetch.mjs';
import { readDotEnv, resolveServiceUrl } from './service-url.mjs';

export { listAllRows as listAll } from '@/lib/content/list';

export const ROOT = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));

export type ScriptClient = SupabaseClient<Database>;

export interface ScriptEnv {
  url: URL;
  publishableKey: string;
  env: Record<string, string>;
}

/** Lit `.env.local`, puis l'environnement du processus, et contrôle l'adresse du service. */
export async function loadScriptEnv(): Promise<ScriptEnv> {
  const env = { ...(await readDotEnv(path.join(ROOT, '.env.local'))), ...process.env } as Record<string, string>;
  const url = await resolveServiceUrl(env.NEXT_PUBLIC_SUPABASE_URL);
  if (!env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    throw new Error('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY doit être définie (dans .env.local).');
  }
  return { url, publishableKey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, env };
}

export type AccountPrefix = 'SUPABASE_PUBLISHER' | 'SUPABASE_ADMIN';

export interface ScriptAccount {
  email?: string;
  password?: string;
  accessToken?: string;
}

// Comptes lus dans l'environnement. Ces variables sont secrètes : jamais dans le code,
// jamais dans une variable NEXT_PUBLIC, jamais affichées.
export function accountFromEnv(env: Record<string, string>, prefix: AccountPrefix): ScriptAccount {
  return {
    email: env[`${prefix}_EMAIL`],
    password: env[`${prefix}_PASSWORD`],
    accessToken: env[`${prefix}_ACCESS_TOKEN`],
  };
}

/** Décrit le mode d'identification dans le journal, sans jamais afficher l'identifiant ni le secret. */
export function describeAccount(account: ScriptAccount): string {
  if (account.accessToken) return 'jeton d’accès personnel';
  if (!account.email || !account.password) return 'aucun compte';
  return 'adresse e-mail et mot de passe';
}

function missingAccount(prefix: AccountPrefix): Error {
  return new Error(
    `Compte ${prefix.toLowerCase()} manquant : définir ${prefix}_EMAIL et ${prefix}_PASSWORD ` +
      `(ou ${prefix}_ACCESS_TOKEN) dans l'environnement. Ces valeurs sont secrètes : jamais dans le code ni dans une variable NEXT_PUBLIC.`,
  );
}

/**
 * Ouvre une session avec un compte réel, pour que les droits appliqués soient exactement
 * ceux du rôle du compte (RLS compris), et non ceux d'une clé qui passerait par-dessus.
 */
export async function openSession(env: ScriptEnv, account: ScriptAccount, prefix: AccountPrefix, roles: string[]): Promise<ScriptClient> {
  if (account.accessToken) {
    const client = createScriptClient(env, account.accessToken);
    await assertRole(client, prefix, roles);
    return client;
  }
  if (!account.email || !account.password) throw missingAccount(prefix);

  const client = createScriptClient(env);
  const { error } = await client.auth.signInWithPassword({ email: account.email, password: account.password });
  if (error) throw new Error(`Connexion du compte ${prefix.toLowerCase()} refusée : ${error.message}`);
  await assertRole(client, prefix, roles);
  return client;
}

async function assertRole(client: ScriptClient, prefix: AccountPrefix, roles: string[]): Promise<void> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error(`Session du compte ${prefix.toLowerCase()} invalide : ${error?.message ?? 'utilisateur absent'}.`);
  const role = data.user.app_metadata?.role;
  if (typeof role !== 'string' || !roles.includes(role)) {
    throw new Error(`Le compte ${prefix.toLowerCase()} porte le rôle « ${String(role)} », attendu : ${roles.join(' ou ')}.`);
  }
}

export function createScriptClient(env: ScriptEnv, accessToken?: string): ScriptClient {
  const guardedFetch = createGuardedFetch([env.url.host]);
  return createClient<Database>(env.url.origin, env.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: guardedFetch },
    ...(accessToken ? { accessToken: async () => accessToken } : {}),
  });
}
