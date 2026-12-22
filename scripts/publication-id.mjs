// Valide l'identifiant de publication reçu par le workflow et l'écrit dans $GITHUB_OUTPUT.
//
//   PUBLICATION_INPUT=<identifiant de la demande>  node scripts/publication-id.mjs
//
// Cet identifiant vient de la fonction `publish` : la demande est enregistrée dans la base
// avant tout déclenchement. Le workflow n'en fabrique jamais un : un lancement manuel avec un
// identifiant inventé serait refusé par `deploy-status` (publication inconnue).
import { appendFile } from 'node:fs/promises';
import { normalizePublicationId } from './lib/publication.mjs';

const id = normalizePublicationId(process.env.PUBLICATION_INPUT);

if (!id) {
  console.error("::error::Identifiant de publication absent ou invalide : le workflow reçoit celui de la demande créée par l'administration (UUID v4). Aucun lancement avec un identifiant inventé.");
  process.exit(1);
}
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `id=${id}\n`);
console.log(`Publication ${id}.`);
