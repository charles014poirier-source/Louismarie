// Applique la proposition validée pour la carte « Théâtre » de l'accueil : lui donne une image
// de la médiathèque, en attendant une vraie photo de scène. Sa photo de banque distante n'a pas
// pu être migrée, et sans image la carte bloque toute publication depuis la base.
//
//   npm run fix:theatre-card                      simulation : dit ce qui changerait
//   npm run fix:theatre-card -- --image=<clé> --apply   écrit la ligne `home_cards`
//
// `--image` est la clé d'une image proposée, jamais un chemin libre :
//   portrait-expression   /images/portraits/portrait-expression.jpg (recommandée)
//   portrait-mode         /images/portraits/portrait-mode.jpg
import profile from '@/data/profile';
import { imageIdFor } from '@/lib/content/ids';
import { collectImages } from '@/lib/content/to-rows';
import { accountFromEnv, describeAccount, loadScriptEnv, openSession } from './lib/supabase-script';

const log = (message: string) => console.log(`[carte théâtre] ${message}`);

const FLAGS = new Set(process.argv.slice(2));
const APPLY = FLAGS.has('--apply');
// Candidates proposées : la clé choisie désigne une image locale du contenu, déjà migrée.
const CANDIDATES = new Map([
  ['portrait-expression', '/images/portraits/portrait-expression.jpg'],
  ['portrait-mode', '/images/portraits/portrait-mode.jpg'],
]);
const REQUESTED = [...FLAGS].find((arg) => arg.startsWith('--image='))?.slice('--image='.length);

async function main() {
  const source = REQUESTED === undefined ? undefined : CANDIDATES.get(REQUESTED);
  if (!source) {
    log(`ARRÊT  choisir une image parmi : ${[...CANDIDATES].map(([key]) => `--image=${key}`).join(', ')}.`);
    process.exit(2);
  }
  const known = collectImages(profile).find((image) => image.src === source);
  if (!known?.storageFolder) {
    log("ARRÊT  l'image n'est pas une image locale migrée du contenu.");
    process.exit(2);
  }
  const imageId = imageIdFor(source);
  log(`Image retenue : ${source} (« ${known.alt} »), ligne d'image ${imageId}.`);

  const env = await loadScriptEnv();
  log(`${APPLY ? 'Écriture' : 'Simulation'} avec le compte « admin » (${describeAccount(accountFromEnv(env.env, 'SUPABASE_ADMIN'))}).`);
  const client = await openSession(env, accountFromEnv(env.env, 'SUPABASE_ADMIN'), 'SUPABASE_ADMIN', ['admin']);

  const image = await client.from('images').select('id,width,height,variants').eq('id', imageId).maybeSingle();
  if (image.error) throw new Error(` Lecture de la ligne d'image refusée (${image.error.message}).`);
  if (!image.data) throw new Error(" la ligne d'image n'existe pas encore : lancer d'abord la migration des images.");
  const card = await client.from('home_cards').select('id,title,link_url,image_id').eq('link_url', '/theatre').maybeSingle();
  if (card.error) throw new Error(` Lecture de la carte refusée (${card.error.message}).`);
  if (!card.data) throw new Error(' aucune carte « Théâtre » en base (lien /theatre).');

  const largest = Math.max(...(image.data.variants ?? []));
  log(`Carte « ${card.data.title} » : image ${card.data.image_id ? 'actuelle ' + card.data.image_id : 'absente'} → ${imageId} (${largest} px de large).`);
  if (largest < 640) log('  À NOTER  moins de 640 px de large : la publication signalera un avertissement (non bloquant).');
  if (!APPLY) {
    log('Aucune écriture. Pour écrire : npm run fix:theatre-card -- --apply');
    return;
  }
  const updated = await client.from('home_cards').update({ image_id: imageId }).eq('id', card.data.id);
  if (updated.error) throw new Error(` Mise à jour refusée (${updated.error.message}).`);
  const check = await client.from('home_cards').select('image_id').eq('id', card.data.id).single();
  log(check.data?.image_id === imageId ? 'Carte mise à jour et relue : image en place.' : 'ARRÊT  la carte ne porte pas la valeur attendue.');
}

main().catch((error: unknown) => {
  log(`ARRÊT  ${(error as Error).message.trim()}`);
  process.exit(1);
});
