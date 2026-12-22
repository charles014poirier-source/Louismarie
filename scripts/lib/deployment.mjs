// Identifiants d'une mise en ligne Cloudflare Pages : trois valeurs voisines, à ne pas confondre.
//
//   - identifiant du déploiement : UUID de 36 caractères attribué par Cloudflare. C'est la
//     sortie `pages-deployment-id` de cloudflare/wrangler-action (lue dans le fichier de sortie
//     de wrangler 3.81.0 ou plus), la clé de l'API Pages et ce qui est transmis à Supabase ;
//   - préfixe court : les 8 premiers caractères de cet identifiant, aussi la première étiquette
//     de l'adresse du déploiement (https://<préfixe>.<projet>.pages.dev) : affichage et contrôle ;
//   - adresse du déploiement : sortie `deployment-url`. La confirmation n'en fait rien : elle lit
//     l'adresse que l'API attribue au déploiement et vérifie qu'elle porte bien son préfixe.
//
// L'identifiant de publication Supabase (UUID v4, entrée du workflow) est une quatrième valeur,
// sans lien avec celles-ci : voir lib/publication.mjs.
// Jamais un identifiant n'est déduit de la liste des déploiements : il vient de l'étape d'envoi.

export const DEPLOYMENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHORT_PREFIX = /^[0-9a-f]{8}$/i;
const URL_LIKE = /^[a-z][a-z0-9+.-]*:/i;

/** Identifiant complet du déploiement, en minuscules ; `null` si absent ou malformé. */
export function normalizeDeploymentId(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  return DEPLOYMENT_ID_PATTERN.test(id) ? id.toLowerCase() : null;
}

/** Préfixe court (8 caractères hexadécimaux) d'un identifiant de déploiement, ou `null`. */
export function deploymentPrefix(value) {
  const id = normalizeDeploymentId(value);
  return id ? id.slice(0, 8) : null;
}

/**
 * Valeur reçue du workflow, validée pour l'usage qui en est fait (API Pages, Supabase) et
 * renvoyée en minuscules. Échoue en nommant ce qui a été reçu à la place.
 * @param {string | null | undefined} value
 * @returns {string}
 */
export function requireDeploymentId(value) {
  const id = normalizeDeploymentId(value);
  if (id) return id;
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) {
    throw new Error(
      "DEPLOYMENT_ID est absent : l'étape d'envoi n'a pas renvoyé l'identifiant du déploiement " +
        '(sortie « pages-deployment-id » de cloudflare/wrangler-action, wrangler 3.81.0 ou plus).',
    );
  }
  if (SHORT_PREFIX.test(raw)) {
    throw new Error(
      'DEPLOYMENT_ID est le préfixe court du déploiement (8 caractères) : son identifiant complet est attendu (UUID, sortie « pages-deployment-id »).',
    );
  }
  if (URL_LIKE.test(raw)) {
    throw new Error('DEPLOYMENT_ID est une adresse : transmettre la sortie « pages-deployment-id », pas « deployment-url ».');
  }
  throw new Error("DEPLOYMENT_ID n'est pas un identifiant de déploiement Pages (UUID de 36 caractères attendu).");
}

/**
 * Adresse que Cloudflare attribue au déploiement `deploymentId`, si elle est bien la sienne :
 * https, sans identifiant ni chemin, hébergée sur <préfixe>.<projet>.pages.dev.
 * @param {string | null | undefined} deploymentId
 * @param {string | null | undefined} rawUrl
 * @param {string} project
 * @returns {string | null} l'origine de l'adresse, ou `null`
 */
export function deploymentUrlFor(deploymentId, rawUrl, project) {
  const prefix = deploymentPrefix(deploymentId);
  if (!prefix || typeof rawUrl !== 'string') return null;
  try {
    const url = new URL(rawUrl);
    // <préfixe>.<projet>.pages.dev : le nom du projet peut occuper plusieurs étiquettes.
    const labels = url.hostname.toLowerCase().split('.');
    const own =
      labels.length >= 4 &&
      prefix === labels[0] &&
      project === labels.slice(1, -2).join('.') &&
      labels.slice(-2).join('.') === 'pages.dev';
    const plain = url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.search && !url.hash;
    return own && plain ? url.origin : null;
  } catch {
    return null;
  }
}
