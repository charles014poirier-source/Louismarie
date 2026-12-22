// Contrôle final de `out/`, juste avant mise en ligne. Deux garanties :
//   1. seuls le site public, ses pages et les médias qu'il cite s'y trouvent ;
//   2. aucun secret n'y figure.
//
// Utilisation : node --import tsx scripts/check-public-output.ts [--prune] [--strict]
//   sans option  liste ce qui serait retiré, et signale les secrets ;
//   --prune     retire de `out/` les fichiers non référencés (jamais dans `public/`) ;
//   --strict    arrête (code 1) s'il reste un fichier non référencé.
// Les secrets et une fiche d'identité du build absente ou périmée arrêtent toujours.
import { readdir, readFile, rm, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildInfoProblems,
  classifyOutput,
  collectReferences,
  findSecrets,
  formatBytes,
  isTextFile,
  manifestFiles,
  secretsFromEnv,
} from './lib/public-output.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = path.join(ROOT, 'out');
const MANIFEST_FILE = path.join(ROOT, 'data/image-manifest.json');

const log = (message: string) => console.log(`[sortie] ${message}`);
const prune = process.argv.includes('--prune');
const strict = process.argv.includes('--strict');

async function walk(dir: string, prefix = ''): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await walk(path.join(dir, entry.name), relative)));
    else files.push(relative);
  }
  return files.sort();
}

async function removeEmptyDirectories(dir: string): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const child = path.join(dir, entry.name);
    await removeEmptyDirectories(child);
    if ((await readdir(child)).length === 0) await rm(child, { recursive: true });
  }
}

async function main() {
  if (!(await stat(OUT_DIR).catch(() => null))) {
    console.error('[sortie] dossier out/ absent : lancer d’abord `npm run build`.');
    process.exit(1);
  }

  // 1. Ce que le site cite : les variantes du manifeste, et les chemins écrits dans l'export.
  const files = await walk(OUT_DIR);
  const manifest = await readFile(MANIFEST_FILE, 'utf8').then((text) => JSON.parse(text)).catch(() => ({}));
  const referenced = manifestFiles(manifest);
  const texts = new Map<string, string>();
  for (const file of files) {
    if (isTextFile(file)) texts.set(file, await readFile(path.join(OUT_DIR, file), 'utf8'));
  }
  for (const found of collectReferences([...texts.values()])) referenced.add(found);

  // 2. Fichiers hors contrat.
  const { kept, unreferenced } = classifyOutput(files, referenced);
  if (unreferenced.length) {
    log(`${unreferenced.length} fichier${unreferenced.length > 1 ? 's' : ''} non référencé${unreferenced.length > 1 ? 's' : ''} par le site ${prune ? 'à retirer' : '(non retiré sans --prune)'} :`);
    for (const file of unreferenced) console.log(`[sortie]   ${file}`);
  }
  if (prune) {
    for (const file of unreferenced) await unlink(path.join(OUT_DIR, file));
    if (unreferenced.length) {
      await removeEmptyDirectories(OUT_DIR);
      log(`${unreferenced.length} fichier${unreferenced.length > 1 ? 's' : ''} retiré${unreferenced.length > 1 ? 's' : ''} de out/.`);
    }
  }

  // 3. Secrets. Les valeurs sont lues dans l'environnement et jamais affichées.
  const secrets: Record<string, string | undefined> = secretsFromEnv();
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  let secretProblems = 0;
  for (const file of kept) {
    const text = texts.get(file) ?? (isTextFile(file) ? await readFile(path.join(OUT_DIR, file), 'utf8') : '');
    const names = findSecrets(text, { secrets, public: [publicKey] });
    for (const name of names) {
      secretProblems += 1;
      console.error(`[sortie] SECRET  ${file} contient ${name}.`);
    }
  }

  // 4. Fiche d'identité du build : sans elle, la mise en ligne ne peut pas être confirmée.
  const info = await readFile(path.join(OUT_DIR, 'build-info.json'), 'utf8').then((text) => JSON.parse(text)).catch(() => null);
  const infoProblems = buildInfoProblems(info, { commit: process.env['GITHUB_SHA'] });
  for (const problem of infoProblems) console.error(`[sortie] BLOQUANT  ${problem}`);

  // 5. Résumé.
  const remaining = prune ? await walk(OUT_DIR) : files;
  let media = 0;
  let totalBytes = 0;
  let pages = 0;
  for (const file of remaining) {
    const { size } = await stat(path.join(OUT_DIR, file));
    totalBytes += size;
    if (file.endsWith('.html')) pages += 1;
    else if (!file.startsWith('_next/') && !file.endsWith('.txt')) media += 1;
  }
  log(`${remaining.length} fichiers (${formatBytes(totalBytes)}), dont ${pages} pages, ${media} médias et fichiers du site.`);
  log(`Source du contenu : ${String(info?.source ?? 'inconnue')}.`);

  const remainingUnreferenced = prune ? classifyOutput(remaining, referenced).unreferenced.length : unreferenced.length;
  if (secretProblems || infoProblems.length || (strict && remainingUnreferenced)) {
    console.error('[sortie] Contrôle non satisfait : rien ne doit être mis en ligne.');
    process.exit(1);
  }
  log('Contrôle satisfait.');
}

main().catch((error: unknown) => {
  console.error(`[sortie] Échec du contrôle : ${(error as Error).message}`);
  process.exit(1);
});
