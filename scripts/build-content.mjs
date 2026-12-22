// Prépare le contenu du site avant `next dev` et `next build`.
//
// CONTENT_SOURCE choisit la source du contenu :
//   static    (par défaut)  `data/profile.ts` et les originaux de `assets/images/` ;
//   preview                 le contenu statique, passé par le mapping Supabase, sans connexion ;
//   supabase                le contenu publié et ses médias, lus dans Supabase (compte « publisher » requis).
//
// Une étape qui échoue arrête le build : le dernier déploiement reste alors en place.
//
// Pour finir, écrit `data/content.ts` : le module que lisent tous les composants. Il exporte
// le contenu statique, ou l'instantané tiré de la base selon le mode. Puis la fiche d'identité
// du build, dans les trois modes : elle permet de confirmer la mise en ligne.
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const source = process.env.CONTENT_SOURCE ?? 'static';

const STEPS = {
  static: [['scripts/optimize-images.mjs'], ['--import', 'tsx', 'scripts/write-build-info.ts']],
  preview: [['scripts/optimize-images.mjs'], ['--import', 'tsx', 'scripts/snapshot-from-static.ts'], ['--import', 'tsx', 'scripts/write-build-info.ts']],
  supabase: [['--import', 'tsx', 'scripts/fetch-content.ts'], ['--import', 'tsx', 'scripts/write-build-info.ts']],
};

const steps = STEPS[source];
if (!steps) {
  console.error(`[contenu] Source inconnue « ${source} » : attendu static, preview ou supabase.`);
  process.exit(1);
}

for (const args of steps) {
  const run = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
  if (run.status !== 0) {
    console.error(`[contenu] Échec de « ${args.join(' ')} » : le build s'arrête.`);
    process.exit(run.status ?? 1);
  }
}

const target = source === 'static' ? './profile' : './content.snapshot';
const contentModule = [
  `// Généré par scripts/build-content.mjs — ne pas modifier.`,
  `// Mode « ${source} » : ${source === 'static' ? 'contenu statique.' : 'instantané tiré de la base.'}`,
  `export { default } from '${target}';`,
  `export type { Profile } from '@/lib/content/profile';`,
  ``,
].join('\n');
await writeFile(path.join(ROOT, 'data/content.ts'), contentModule);
