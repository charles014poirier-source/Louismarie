// Adresse du service Supabase et lecture des fichiers `.env`, partagés par les scripts.
import { lookup } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';

export const ALLOWED_HOST_SUFFIX = '.supabase.co';

// Lit un fichier `.env` simple ; un fichier absent n'est pas une erreur.
export async function readDotEnv(file) {
  const variables = {};
  try {
    const content = await readFile(file, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (match) variables[match[1]] = match[2].replace(/^(["'])(.*)\1$/, '$2');
    }
  } catch {
    // Fichier absent : les variables d'environnement du processus font foi.
  }
  return variables;
}

// Vrai pour une adresse qui désigne la machine elle-même ou un réseau interne.
export function isPrivateAddress(address) {
  if (address.includes(':')) {
    const ipv6 = address.toLowerCase();
    const mapped = ipv6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return (
      ipv6 === '::' ||
      ipv6 === '::1' ||
      /^f[cd]/.test(ipv6) ||
      /^fe[89ab]/.test(ipv6)
    );
  }

  const [a, b] = address.split('.').map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

// Contrôle un hôte avant toute requête : ni nom local, ni adresse IP littérale, et un nom
// qui ne résout vers aucune adresse privée ou réservée.
export async function assertPublicHost(host) {
  if (host === 'localhost' || host.includes(':') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    throw new Error(`Hôte refusé (« ${host} ») : adresse locale ou IP.`);
  }

  let addresses;
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw new Error(`Hôte introuvable (« ${host} »).`);
  }

  const privateAddresses = addresses.map((entry) => entry.address).filter(isPrivateAddress);
  if (privateAddresses.length) {
    throw new Error(`L’hôte ${host} résout vers une adresse privée ou réservée (${privateAddresses[0]}).`);
  }
}

// Contrôle l'adresse du service avant toute requête : https uniquement, domaine Supabase,
// aucun identifiant dans l'URL, et un hôte qui ne résout pas vers une adresse privée ou réservée.
export async function resolveServiceUrl(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL n’est pas une URL valide.');
  }

  const host = url.hostname;
  if (url.protocol !== 'https:') throw new Error(`Protocole refusé (« ${url.protocol} ») : https requis.`);
  if (url.username || url.password) throw new Error('Identifiants interdits dans l’URL du service.');
  if (!host.endsWith(ALLOWED_HOST_SUFFIX) || host === ALLOWED_HOST_SUFFIX.slice(1)) {
    throw new Error(`Domaine refusé (« ${host} ») : seuls les domaines en *${ALLOWED_HOST_SUFFIX} sont autorisés.`);
  }

  await assertPublicHost(host);
  return url;
}

// Même contrôle pour une adresse quelconque, limitée à une liste explicite d'hôtes
// (avec leur port s'il n'est pas standard). Utilisé par les scripts de publication.
export async function resolveAllowedUrl(rawUrl, allowedHosts, label = 'URL') {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`${label} invalide : ${String(rawUrl).slice(0, 80)}`);
  }

  if (url.protocol !== 'https:') throw new Error(`Protocole refusé (« ${url.protocol} ») : https requis.`);
  if (url.username || url.password) throw new Error('Identifiants interdits dans l’URL.');

  const port = url.port && url.port !== '443' ? `:${url.port}` : '';
  if (!allowedHosts.has(`${url.hostname.toLowerCase()}${port}`)) {
    throw new Error(`Hôte refusé (« ${url.hostname} ») : seuls ${[...allowedHosts].join(', ')} sont autorisés.`);
  }

  await assertPublicHost(url.hostname);
  return url;
}
