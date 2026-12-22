// Écriture de l'instantané de contenu : un module TypeScript typé, pour que le build
// vérifie la forme de ce que la base a fourni, en plus de la validation à l'exécution.import { writeFile } from 'node:fs/promises';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Profile } from '@/lib/content/profile';
import { ROOT } from './supabase-script';

const SNAPSHOT_MODULE = path.join(ROOT, 'data/content.snapshot.ts');

export async function writeSnapshot(profile: Profile, source: 'supabase' | 'preview'): Promise<void> {
  const json = JSON.stringify(profile, null, 2);
  const module = [
    `// Généré par scripts/build-content.mjs (mode « ${source} ») — ne pas modifier.`,
    `// Contenu lu par les composants du site, sous la forme définie dans lib/content/profile.ts.`,
    `import type { Profile } from '@/lib/content/profile';`,
    ``,
    `// \`satisfies\` fait vérifier cette forme par le compilateur : un écart arrête le build.`,
    `const snapshot = ${json} satisfies Profile;`,
    ``,
    `export default snapshot;`,
    ``,
  ].join('\n');
  await writeFile(SNAPSHOT_MODULE, module);
}
