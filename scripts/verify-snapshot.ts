// Après le build, avant l'envoi : le contenu de la base est-il toujours celui de l'instantané ?
//
//   node --import tsx scripts/verify-snapshot.ts
//
// Le build lit les tables l'une après l'autre et construit un site à partir de cet état.
// Ici, toutes les tables sont relues avec le compte « publisher » et l'empreinte est
// comparée à celle de la fiche du build. Un écart signifie qu'une modification a été
// enregistrée pendant la construction : la publication s'arrête, rien n'est envoyé, et le
// site en ligne reste sur sa dernière version. Les lignes concernées sont nommées.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { changedRows, readContent, readSnapshotRaw, snapshotHash } from './lib/content-snapshot';
import { ROOT, accountFromEnv, describeAccount, loadScriptEnv, openSession } from './lib/supabase-script';

const log = (message: string) => console.log(`[instantané] ${message}`);

async function main() {
  const info = JSON.parse(await readFile(path.join(ROOT, 'out/build-info.json'), 'utf8')) as { snapshotHash?: unknown };
  if (typeof info.snapshotHash !== 'string' || !/^[0-9a-f]{64}$/.test(info.snapshotHash)) {
    log("ARRÊT  la fiche du build ne porte pas d'empreinte d'instantané (build en mode statique ?).");
    process.exit(1);
  }

  const env = await loadScriptEnv();
  // Dans GitHub Actions, le compte « publisher » seul est accepté ; en local, « admin » peut
  // le remplacer tant que ce compte n'existe pas.
  const roles = process.env.GITHUB_ACTIONS === 'true' ? ['publisher'] : ['publisher', 'admin'];
  const client = await openSession(env, accountFromEnv(env.env, 'SUPABASE_PUBLISHER'), 'SUPABASE_PUBLISHER', roles);
  log(`Relecture du contenu avec le compte « publisher » (${describeAccount(accountFromEnv(env.env, 'SUPABASE_PUBLISHER'))}).`);

  const now = await readContent(client);
  const hash = snapshotHash(now);
  if (hash !== info.snapshotHash) {
    log(`ARRÊT  le contenu a été modifié pendant la construction (instantané ${info.snapshotHash.slice(0, 12)}…, base ${hash.slice(0, 12)}…).`);
    const before = await readSnapshotRaw();
    if (before) for (const change of changedRows(before, now).slice(0, 20)) log(`  ${change}`);
    log("Aucun envoi : le site en ligne reste sur sa dernière version. Relancer la publication quand les modifications sont terminées.");
    process.exit(1);
  }
  log(`Confirmé : la base est toujours dans l'état construit (${hash.slice(0, 12)}…).`);
}

main().catch((error: unknown) => {
  log(`ARRÊT  ${(error as Error).message.trim()}`);
  process.exit(1);
});
