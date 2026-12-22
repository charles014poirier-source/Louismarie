// Envoi d'un message de contact au service qui le reçoit.
//
// Le service attendu est une Supabase Edge Function. Par sécurité, seule une adresse
// répondant à ce contrat est utilisée : protocole https, domaine *.supabase.co,
// aucun identifiant dans l'URL et aucune redirection suivie.

const ENDPOINT = process.env.NEXT_PUBLIC_CONTACT_ENDPOINT;
const ALLOWED_HOST_SUFFIX = '.supabase.co';

export interface ContactMessage {
  name: string;
  email: string;
  message: string;
}

/** true quand un service de contact configuré et autorisé peut recevoir les messages. */
export function isContactEndpointConfigured(): boolean {
  return resolveContactEndpoint() !== undefined;
}

function resolveContactEndpoint(): string | undefined {
  if (!ENDPOINT) return undefined;

  try {
    const url = new URL(ENDPOINT);
    const isAllowed =
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      url.hostname.endsWith(ALLOWED_HOST_SUFFIX) &&
      url.hostname !== ALLOWED_HOST_SUFFIX.slice(1);

    return isAllowed ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Poste le message au service de contact. Échoue si le service n'est pas configuré. */
export async function sendContactMessage(payload: ContactMessage): Promise<void> {
  const endpoint = resolveContactEndpoint();
  if (!endpoint) throw new Error('Service de contact non configuré');

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    redirect: 'error',
  });

  if (!response.ok) throw new Error(`Réponse ${response.status}`);
}
