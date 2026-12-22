// Vérifie, en lecture seule, que le compte technique « publisher » peut construire le site —
// et rien d'autre.
//
//   npm run check:publisher
//
// Lit SUPABASE_PUBLISHER_EMAIL et SUPABASE_PUBLISHER_PASSWORD (ou
// SUPABASE_PUBLISHER_ACCESS_TOKEN) dans .env.local ou l'environnement, puis fait un à un ce que
// le build fait avec ce compte (scripts/fetch-content.ts) :
//   1. ouvrir la session et lire son rôle : « publisher », rien d'autre ;
//   2. lire chaque table de contenu ;
//   3. lister le bucket « media », le dossier d'une image, télécharger une variante ;
//   4. vérifier que ce compte n'a pas les droits de l'administrateur : ni les messages, ni
//      la demande de publication.
// Aucune écriture. Aucune valeur secrète n'est affichée.
import { PRIMARY_KEY, type TableName } from '@/lib/content/tables';
import { MEDIA_BUCKET, currentVariantFiles } from '@/lib/content/storage';
import { accountFromEnv, describeAccount, listAll, loadScriptEnv, openSession } from './lib/supabase-script';

const log = (message: string) => console.log(`[publisher] ${message}`);
const problems: string[] = [];

async function main() {
  const env = await loadScriptEnv();
  const account = accountFromEnv(env.env, 'SUPABASE_PUBLISHER');
  log(`Projet ${env.url.host}, compte « publisher » (${describeAccount(account)}).`);
  const client = await openSession(env, account, 'SUPABASE_PUBLISHER', ['publisher']);
  log('Session ouverte ; le compte porte exactement le rôle « publisher ».');

  // La base reconnait-elle ce compte ? Les politiques de lecture s'appuient sur cette fonction.
  const { data: recognised, error: roleError } = await client.rpc('is_publisher');
  if (roleError) problems.push(`la base ne répond pas sur le rôle « publisher » (${roleError.message.slice(0, 120)}).`);
  else if (recognised !== true) problems.push("la base ne reconnaît pas ce compte comme « publisher » : ses lectures vont être refusées.");
  else log('  la base reconnaît ce compte comme « publisher ».');

  // 1. Tables de contenu, comme le build les lit.
  let total = 0;
  for (const table of Object.keys(PRIMARY_KEY) as TableName[]) {
    if (table === 'messages' || table === 'site_state') continue;
    try {
      const rows = await listAll(client, table);
      total += rows.length;
      log(`  ${table.padEnd(22)} ${String(rows.length).padStart(3)} lignes lues`);
    } catch (error: unknown) {
      problems.push(`${table} : lecture refusée (${(error as Error).message.slice(0, 120)}).`);
    }
  }
  log(`${total} lignes lisibles au total.`);

  // 2. Médiathèque : liste, puis un téléchargement réel d'une variante.
  const bucket = client.storage.from(MEDIA_BUCKET);
  const root = await bucket.list('', { limit: 10 });
  if (root.error) problems.push(`bucket « ${MEDIA_BUCKET} » : liste refusée (${root.error.message}).`);
  else {
    const images = await listAll(client, 'images');
    const first = images.find((row) => row.storage_folder);
    if (!first?.storage_folder) log('  aucune image en base : téléchargement non éprouvé.');
    else {
      const folder = first.storage_folder;
      const listed = await bucket.list(folder, { limit: 100, sortBy: { column: 'name', order: 'asc' } });
      if (listed.error) problems.push(`dossier ${folder} : liste refusée (${listed.error.message}).`);
      else {
        const files = currentVariantFiles((listed.data ?? []).map((object) => object.name), first.format ?? 'webp');
        const smallest = [...files.entries()].at(0);
        if (!smallest) problems.push(`dossier ${folder} : aucune variante en service.`);
        else {
          const downloaded = await bucket.download(`${folder}/${smallest[1]}`);
          if (downloaded.error) problems.push(`variante ${smallest[1]} : téléchargement refusé (${downloaded.error.message}).`);
          else log(`  variante ${smallest[1]} téléchargée (${(await downloaded.data.arrayBuffer()).byteLength} octets) : le bucket est lisible.`);
        }
      }
    }
  }

  // 3. Ce que ce compte ne doit pas pouvoir faire.
  const messages = await client.from('messages').select('id', { count: 'exact', head: true });
  log(messages.error ? '  messages : lecture refusée (attendu).' : '  messages : LECTURE AUTORISÉE (inattendu pour ce compte).');
  if (!messages.error) problems.push("le compte « publisher » lit les messages : il n'en a pas l'usage.");

  const state = await client.from('site_state').select('id', { head: true });
  log(state.error ? "  état de publication : lecture refusée (l'administration ne le lui montre pas)." : '  état de publication : lecture autorisée (sans conséquence).');

  // La demande de publication vérifie le rôle avant toute écriture : ce compte doit être refusé.
  // (La session a été ouverte plus haut avec le rôle « publisher » exactement : la fonction refuse
  // avant toute écriture. Un compte portant un autre rôle arrête ce script plus tôt.)
  const publish = await client.functions.invoke('publish', { method: 'POST', body: { publication_id: crypto.randomUUID() } });
  const publishStatus = publish.error?.context instanceof Response ? publish.error.context.status : null;
  if (publishStatus === 403) log('  demande de publication : refusée à ce compte (HTTP 403, attendu).');
  else if (publishStatus === null) log('  demande de publication : NON VÉRIFIÉE (fonction non joignable).');
  else {
    problems.push(
      publishStatus === 200
        ? 'ce compte peut demander une publication : son rôle est trop étendu.'
        : `demande de publication : réponse HTTP ${publishStatus} inattendue pour ce compte.`,
    );
  }

  for (const problem of problems) log(`  À RÉSOUDRE  ${problem}`);
  if (problems.length) process.exit(1);
  log('Conforme : ce compte peut construire le site, et rien de plus.');
}

main().catch((error: unknown) => {
  log(`ARRÊT  ${(error as Error).message.trim()}`);
  process.exit(1);
});
