// Règles du contrôle de `out/` avant mise en ligne : ce qui doit s'y trouver, ce qui n'a
// rien à y faire, et ce qui ne doit jamais s'y trouver. Fonctions pures, éprouvées par
// tests/publication.test.ts. La lecture et l'écriture des fichiers restent dans
// scripts/check-public-output.ts.

// Fichiers de la racine qui font partie du site quel que soit le contenu.
export const ROOT_FILES = new Set([
  '_headers',
  '_redirects',
  '_routes.json',
  'robots.txt',
  'sitemap.xml',
  'build-info.json',
  'icon.svg',
  'favicon.ico',
  'og.jpg',
]);

// Parties de l'export à ne pas examiner fichier par fichier : elles sont cohérentes entre elles.
export const ROOT_DIRECTORIES = new Set(['_next']);

// Extensions des pages exportées (HTML, et charge utile React en `.txt`).
const PAGE_SUFFIXES = ['.html', '.txt'];

// Fichiers à lire pour y chercher des secrets et des références.
const TEXT_SUFFIXES = new Set(['.html', '.txt', '.js', '.mjs', '.css', '.json', '.map', '.xml', '.svg', '.webmanifest']);

// Chemin local cité dans un fichier exporté : attributs src, srcset, href, url(...), et la
// charge utile React des pages. Seuls les chemins d'asset sont retenus.
const LOCAL_ASSET = /\/[A-Za-z0-9_.~%@+-]+(?:\/[A-Za-z0-9_.~%@+-]+)*\.(?:webp|avif|jpe?g|png|gif|svg|ico|woff2?|ttf|otf|mp4|webm|mp3|pdf)\b/g;

// Signes de secrets, indépendants des valeurs connues de l'environnement.
const SECRET_PATTERNS = [
  ['un jeton Web (JWT)', /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/],
  ['une clé secrète Supabase (sb_secret_)', /\bsb_secret_[A-Za-z0-9_-]{8,}/],
  ['un jeton d’accès Supabase (sbp_)', /\bsbp_[A-Za-z0-9]{8,}/],
  ['un jeton GitHub', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/],
  ['une clé privée', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];

// Variables d'environnement secrètes dont la valeur ne doit jamais apparaître dans `out/`.
// Les adresses e-mail en sont absentes : une adresse n'est pas un secret, et celle du compte
// « publisher » peut être aussi celle que le site affiche pour contacter l'artiste.
export const SECRET_VARIABLES = [
  'CLOUDFLARE_API_TOKEN',
  'CLOUDFLARE_API_KEY',
  'CLOUDFLARE_ACCOUNT_ID',
  'SUPABASE_PUBLISHER_PASSWORD',
  'SUPABASE_PUBLISHER_ACCESS_TOKEN',
  'SUPABASE_ADMIN_PASSWORD',
  'SUPABASE_ADMIN_ACCESS_TOKEN',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SUPABASE_SECRET_KEY',
  'DEPLOY_STATUS_SECRET',
  'PUBLISH_GITHUB_TOKEN',
  'GITHUB_TOKEN',
  'GH_TOKEN',
];

export function isTextFile(relativePath) {
  const name = relativePath.split('/').at(-1);
  const dot = name.lastIndexOf('.');
  return dot === -1 || TEXT_SUFFIXES.has(name.slice(dot).toLowerCase());
}

/** Chemins cités dans un texte exporté, décodés (`%20` → espace). */
export function collectReferences(texts) {
  const found = new Set();
  for (const text of texts) {
    for (const match of text.matchAll(LOCAL_ASSET)) {
      try {
        found.add(decodeURIComponent(match[0]));
      } catch {
        found.add(match[0]);
      }
    }
  }
  return found;
}

/** Fichiers des variantes décrites par `data/image-manifest.json`. @param {Record<string, any> | null | undefined} [manifest] */
export function manifestFiles(manifest) {
  const files = new Set();
  for (const entry of Object.values(manifest ?? {})) {
    for (const width of entry?.widths ?? []) files.add(`${entry.base}-${width}.webp`);
  }
  return files;
}

/**
 * Répartit les fichiers de `out/` : `kept` (pages, fichiers du site, médias cités) et
 * `unreferenced` (le reste : originaux oubliés dans `public/`, médias d'un contenu dépublié).
 * `referenced` réunit les variantes du manifeste et les chemins cités dans l'export.
 * Les pages exportées sont conservées à toute profondeur (`admin/login.html`).
 */
export function classifyOutput(relativePaths, referenced) {
  const kept = [];
  const unreferenced = [];
  for (const relativePath of relativePaths) {
    const parts = relativePath.split('/');
    const name = parts.at(-1);
    const inRoot = parts.length === 1;
    if (
      parts[0] === '_next' ||
      (inRoot && ROOT_DIRECTORIES.has(name)) ||
      (inRoot && ROOT_FILES.has(name)) ||
      PAGE_SUFFIXES.some((suffix) => name.endsWith(suffix)) ||
      referenced.has(`/${relativePath}`)
    ) {
      kept.push(relativePath);
    } else {
      unreferenced.push(relativePath);
    }
  }
  return { kept, unreferenced };
}

/**
 * Noms des secrets présents dans un texte. `secrets` associe un nom de variable à sa valeur ;
 * `public` liste les valeurs conçues pour être publiques (la clé « publishable »), masquées
 * avant la recherche pour qu'un jeton légitime ne déclenche pas l'alarme.
 * Retourne des noms, jamais des valeurs.
 * @param {string} text
 * @param {{ secrets: Record<string, string | undefined>, public?: (string | undefined)[] }} options
 * @returns {string[]}
 */
export function findSecrets(text, { secrets, public: publicValues = [] }) {
  let scanned = text;
  for (const value of publicValues) {
    if (typeof value === 'string' && value.length >= 8) scanned = scanned.split(value).join('__VALEUR_PUBLIQUE__');
  }

  const found = [];
  for (const [name, value] of Object.entries(secrets)) {
    if (typeof value === 'string' && value.length >= 8 && scanned.includes(value)) found.push(name);
  }
  for (const [label, pattern] of SECRET_PATTERNS) {
    if (pattern.test(scanned)) found.push(label);
  }
  return found;
}

/** Secrets de l'environnement, par nom de variable. @param {Record<string, string | undefined>} [env] @returns {Record<string, string>} */
export function secretsFromEnv(env = process.env) {
  /** @type {Record<string, string>} */
  const secrets = {};
  for (const name of SECRET_VARIABLES) {
    if (env[name]) secrets[name] = env[name];
  }
  return secrets;
}

/** Problèmes de la fiche d'identité du build (`out/build-info.json`). @param {any} info @param {{ commit?: string | null, now?: number, maxAgeMs?: number }} [options] */
export function buildInfoProblems(info, { commit, now = Date.now(), maxAgeMs = 3 * 60 * 60 * 1000 } = {}) {
  const problems = [];
  if (!info || typeof info !== 'object') return ['build-info.json est absent ou illisible : la mise en ligne ne pourrait pas être confirmée.'];
  if (typeof info.builtAt !== 'string' || !Number.isFinite(Date.parse(info.builtAt))) {
    problems.push('build-info.json n’indique pas de date de construction.');
  } else {
    const age = now - Date.parse(info.builtAt);
    if (age < -5 * 60 * 1000 || age > maxAgeMs) problems.push(`build-info.json est périmé (${info.builtAt}).`);
  }
  if (typeof info.contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(info.contentHash)) {
    problems.push('build-info.json n’indique pas d’empreinte de contenu.');
  }
  if (commit && info.commit !== commit) {
    problems.push(`build-info.json annonce le commit ${String(info.commit)}, attendu ${commit}.`);
  }
  return problems;
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}
