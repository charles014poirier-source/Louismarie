// Tests de la médiathèque : convention des fichiers, règle des variantes, plan de migration.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import {
  MAX_VARIANTS,
  currentVariantFiles,
  nextVariantVersion,
  parseVariantFileName,
  variantFileName,
  variantRuleProblem,
} from '@/lib/content/storage';
import { imageRow, planImages } from '../scripts/migrate-images';
import { prepareImage } from '../scripts/lib/image-variants.mjs';
import { ROOT } from '../scripts/lib/supabase-script';

test('un fichier de variante se nomme par sa largeur, puis par sa version quand il est remplacé', () => {
  assert.equal(variantFileName(480), 'w480.webp');
  assert.equal(variantFileName(480, 2), 'w480-v2.webp');
  assert.deepEqual(parseVariantFileName('w480.webp'), { width: 480, version: 1, format: 'webp' });
  assert.deepEqual(parseVariantFileName('w1417-v3.webp'), { width: 1417, version: 3, format: 'webp' });
  assert.equal(parseVariantFileName('original.jpg'), null);
  assert.equal(parseVariantFileName('../../etc/passwd'), null);
});

test('le fichier en service d’une largeur est la version la plus élevée du dossier', () => {
  const names = ['original.jpg', 'w96.webp', 'w480.webp', 'w480-v2.webp', 'w480-v3.webp', 'w320-v10.webp'];
  assert.deepEqual([...currentVariantFiles(names)], [
    [96, 'w96.webp'],
    [320, 'w320-v10.webp'],
    [480, 'w480-v3.webp'],
  ]);
  // Seul le format déclaré compte.
  assert.deepEqual([...currentVariantFiles(['w96.webp', 'w96.png'], 'webp')], [[96, 'w96.webp']]);
  assert.equal(nextVariantVersion(names, 480), 4);
  assert.equal(nextVariantVersion(names, 640), 1);
});

test('la règle des variantes reflète celle de la base : largeur d’origine acceptée, le reste refusé', () => {
  assert.equal(variantRuleProblem([96, 120], 120), null);
  assert.equal(variantRuleProblem([96, 192, 320, 480, 640, 960, 1280, 1417], 1417), null);
  assert.equal(variantRuleProblem([96, 8192], 8192), null);
  assert.equal(variantRuleProblem(Array.from({ length: MAX_VARIANTS }, (_, index) => index + 1), MAX_VARIANTS), null);
  // Plus grande largeur déclarée absente.
  assert.match(variantRuleProblem([192], 960) ?? '', /plus grande largeur/);
  assert.match(variantRuleProblem([96, 480], 960) ?? '', /plus grande largeur/);
  // Au-delà de la largeur déclarée.
  assert.match(variantRuleProblem([96, 960, 1280], 960) ?? '', /au-delà de la largeur déclarée/);
  // Bornes.
  assert.match(variantRuleProblem([96, 8193], 8193) ?? '', /au-delà de 8192/);
  assert.match(variantRuleProblem([0, 960], 960) ?? '', /non entière ou nulle/);
  assert.match(variantRuleProblem([...Array.from({ length: MAX_VARIANTS }, (_, index) => index + 1), 960], 960) ?? '', /16 au plus/);
  assert.ok(variantRuleProblem([], 960));
});

test('le plan conserve la largeur d’origine de chaque image, sans l’agrandir et avec son identifiant', async () => {
  const planned = await planImages();
  assert.ok(planned.length > 0);
  for (const item of planned) {
    const { meta } = await prepareImage(path.join(ROOT, 'assets/images', item.source.file!));
    // La plus grande variante est la largeur d'origine, jamais davantage.
    assert.equal(item.width, meta.width, item.source.file ?? '');
    assert.equal(item.widths.at(-1), meta.width, item.source.file ?? '');
    assert.ok(item.widths.every((width) => width <= meta.width), item.source.file ?? '');
    assert.ok(item.widths.length <= MAX_VARIANTS, item.source.file ?? '');
    assert.equal(variantRuleProblem(item.widths, item.width), null, item.source.file ?? '');
    // Ligne : identifiant reproductible, dossier imposé, colonnes cohérentes avec le plan.
    const row = imageRow(item);
    assert.equal(row.id, item.id);
    assert.equal(row.storage_folder, `images/${item.id}`);
    assert.equal(row.width, item.width);
    assert.equal(row.height, item.height);
    assert.deepEqual(row.variants, item.widths);
  }
  // Les petites images (affiches de films, portraits de galerie) gardent leur propre largeur :
  // elles ne sont plus réduites à la seule variante de 96 px.
  const small = planned.filter((item) => item.width < 200);
  assert.ok(small.length >= 4);
  for (const item of small) assert.ok(item.widths.includes(item.width), item.source.file ?? '');
});
