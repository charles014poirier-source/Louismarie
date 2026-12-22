// Écrit la fiche d'identité du build : public/build-info.json, donc out/build-info.json.
//
// Lancé à la fin de scripts/build-content.mjs, dans les trois modes. Après la mise en ligne,
// scripts/confirm-deployment.mjs relit ce fichier sur le site et le compare à celui du build :
// c'est la preuve que ce qui est servi vient bien de cette construction.
//
// Trois y sont consignés quand ils existent :
//   - contentHash   : empreinte du contenu construit (le profil lu par les composants) ;
//   - snapshotHash  : empreinte de l'état de la base au moment de la lecture, pour vérifier
//                     après le build que rien n'a bougé (scripts/verify-snapshot.ts) ;
//   - publicationId : identifiant de la publication demandée (PUBLICATION_ID), pour confirmer
//                     que la version servie est bien celle-ci.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { Profile } from '@/lib/content/profile';
import { readSnapshotMeta } from './lib/content-snapshot';
import { normalizePublicationId } from './lib/publication.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BUILD_INFO_FILE = path.join(ROOT, 'public/build-info.json');
const SNAPSHOT_MODULE = path.join(ROOT, 'data/content.snapshot.ts');

const SOURCES = ['static', 'preview', 'supabase'];

const log = (message: string) => console.log(`[contenu] ${message}`);

function stop(message: string): never {
  console.error(`[contenu] Échec de la fiche du build : ${message}`);
  process.exit(1);
}

// Commit en cours : fourni par GitHub Actions, sinon lu dans le dépôt local.
async function currentCommit(): Promise<string | null> {
  if (process.env['GITHUB_SHA']) return process.env['GITHUB_SHA'];
  try {
    const { stdout } = await promisify(execFile)('git', ['rev-parse', 'HEAD'], { cwd: ROOT });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function main() {
  const source = process.env.CONTENT_SOURCE ?? 'static';
  if (!SOURCES.includes(source)) stop(`source inconnue « ${source} » : attendu ${SOURCES.join(', ')}.`);

  // Le module est choisi à l'exécution : l'instantané n'existe qu'après un build qui l'écrit.
  const content = source === 'static' ? '@/data/profile' : '@/data/content.snapshot';
  const profile = (await import(content)).default as Profile;
  if (source === 'static') {
    // L'instantané d'un build précédent ne doit pas pouvoir être pris pour le contenu actuel.
    await rm(SNAPSHOT_MODULE, { force: true });
  }

  const info: Record<string, unknown> = {
    source,
    builtAt: new Date().toISOString(),
    commit: await currentCommit(),
    contentHash: createHash('sha256').update(JSON.stringify(profile)).digest('hex'),
  };

  // Hors mode statique, la fiche dit quel état de la base a été construit.
  const meta = source === 'static' ? null : await readSnapshotMeta();
  if (meta && /^[0-9a-f]{64}$/.test(meta.snapshotHash)) info.snapshotHash = meta.snapshotHash;
  else if (source === 'supabase') stop("l'empreinte de l'instantané manque (data/snapshot-meta.json) : lancer le build complet.");

  // Identifiant de la publication demandée, quand le build en fait partie.
  if (process.env['PUBLICATION_ID']) {
    const publicationId = normalizePublicationId(process.env['PUBLICATION_ID']);
    if (!publicationId) stop('PUBLICATION_ID n’est pas un identifiant de publication valide (UUID attendu).');
    info.publicationId = publicationId;
  }

  await writeFile(BUILD_INFO_FILE, JSON.stringify(info, null, 2) + '\n');
  log(`Fiche du build écrite (source « ${source} », commit ${String(info.commit ?? 'inconnu').slice(0, 12)}${info.snapshotHash ? `, instantané ${String(info.snapshotHash).slice(0, 12)}…` : ''}).`);
}

main().catch((error: unknown) => {
  stop((error as Error).message);
});
