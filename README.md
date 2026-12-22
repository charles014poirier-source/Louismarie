# Louis-Marie Audubert — Site vitrine

Site officiel de Louis-Marie Audubert, acteur et musicien français.

## Stack

- Next.js 15 (App Router), export statique dans `out/`
- TypeScript, Tailwind CSS
- Hébergement : Cloudflare Pages

## Commandes

```bash
npm install
npm run dev      # serveur de développement (http://localhost:3000)
npm run build    # génère les images, puis exporte le site dans out/
npm run images   # régénère uniquement les variantes d'images
```

`npm run dev` et `npm run build` commencent par `scripts/optimize-images.mjs`
(scripts `predev` et `prebuild`) : le site ne peut pas se construire sans les images générées.

## Structure

```
app/                      # Pages (une par rubrique) et mise en page
components/               # Composants réutilisables
data/profile.ts           # Tout le contenu du site
assets/images/            # Originaux des images, hors dossier public
scripts/optimize-images.mjs
lib/image-loader.js       # Sert la variante d'image adaptée à l'écran
lib/contact.ts            # Envoi du formulaire de contact
public/_headers           # Règles de cache (Cloudflare Pages)
```

## Contenu

Tout le contenu modifiable vit dans `data/profile.ts`, section par section :
identité et biographie, coordonnées, filmographie, théâtre, musique, photos.
C'est le seul fichier à modifier pour changer un texte, une date ou une photo.
Il servira de modèle au découpage des tables Supabase.

## Images

- Les originaux sont rangés dans `assets/images/`, par catégorie, avec des noms sans espaces ni accents.
- Dans le contenu, une image est désignée par son chemin logique : `/images/portraits/portrait-mer.jpg`.
- À chaque lancement, plusieurs largeurs en WebP sont générées dans `public/img/` et décrites dans
  `data/image-manifest.json`. Les deux sont ignorés par git.
- Un recadrage peut être défini par image dans `CROPS` (`scripts/optimize-images.mjs`).

La procédure pas à pas pour ajouter une photo se trouve dans « COMMENT AJOUTER VOS IMAGES.md ».

## Formulaire de contact

- Sans configuration, le formulaire prépare un e-mail dans le logiciel de messagerie du visiteur.
  Il n'affiche jamais de faux « message envoyé ».
- Pour un envoi réel, définir `NEXT_PUBLIC_CONTACT_ENDPOINT` avec l'adresse d'une Supabase Edge Function
  (`https://<projet>.supabase.co/functions/v1/contact`). Elle reçoit en POST un JSON `{ name, email, message }`
  et doit répondre avec un code 2xx. Seules les adresses https en `*.supabase.co` sont acceptées (`lib/contact.ts`).

## Déploiement

```bash
npm run build
npx wrangler pages deploy out
```

L'adresse publique utilisée pour les balises canoniques, Open Graph et le sitemap est
`https://louismarie.pages.dev`. Elle se remplace avec la variable `NEXT_PUBLIC_SITE_URL`.
