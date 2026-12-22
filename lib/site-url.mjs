// Adresse publique du site : celle de la variable d'environnement du dépôt
// (NEXT_PUBLIC_SITE_URL) si elle est renseignée, sinon celle du contenu.
//
// Sans dépendance, pour rester lisible par les tests alors que le contenu du site n'est pas
// encore construit. Une variable absente ou vide (une variable GitHub non renseignée arrive
// sous forme de chaîne vide) ne doit jamais donner une adresse vide.

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function valid(value) {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password;
  } catch {
    return false;
  }
}

/**
 * Adresse publique du site, sans barre finale.
 * @param {string | undefined} variable valeur de NEXT_PUBLIC_SITE_URL
 * @param {string | undefined} fromContent adresse portée par le contenu du site
 * @returns {string}
 */
export function resolveSiteUrl(variable, fromContent) {
  const chosen = text(variable);
  const source = chosen ? 'NEXT_PUBLIC_SITE_URL' : 'l’adresse du contenu';
  const value = chosen || text(fromContent);
  if (!value) {
    throw new Error('Adresse publique du site introuvable : NEXT_PUBLIC_SITE_URL est vide et le contenu n’en porte pas.');
  }
  if (!valid(value)) {
    throw new Error(`Adresse publique du site invalide dans ${source} (adresse complète attendue, https://…) : « ${value.slice(0, 60)} ».`);
  }
  return value.replace(/\/+$/, '');
}
