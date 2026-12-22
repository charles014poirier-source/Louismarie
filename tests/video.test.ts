// Tests du lien vers une vidéo hébergée : npm test. Aucune connexion.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { videoPageUrl } from '@/lib/video';

test("le lien vers une vidéo hébergée n'accepte qu'un identifiant de la forme attendue", () => {
  assert.equal(videoPageUrl('vimeo', '34025156'), 'https://vimeo.com/34025156');
  assert.equal(videoPageUrl('youtube', 'dQw4w9WgXcQ'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  // Rien d'autre ne se glisse dans l'adresse : ni chemin, ni paramètre, ni espace, ni identifiant
  // de l'autre plateforme.
  for (const platform of ['vimeo', 'youtube'] as const) {
    for (const videoId of ['', ' ', '34025156?autoplay=1', '../machin', 'abc/def', "x'y", 'https://exemple.fr', '1\n2', 'é']) {
      assert.equal(videoPageUrl(platform, videoId), null, `${platform} « ${videoId} »`);
    }
  }
  assert.equal(videoPageUrl('vimeo', 'dQw4w9WgXcQ'), null);
  assert.equal(videoPageUrl('youtube', '34025156'), null);
  assert.equal(videoPageUrl('vimeo', '1'.repeat(21)), null);
});
