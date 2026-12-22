# Comment ajouter vos images

## 1. Poser l'original

Copier la photo dans `assets/images/`, dans le dossier de sa catégorie :

```
assets/images/
├── portraits/     # Portraits et photos de plateau
├── cinema/        # Affiches de films
├── theatre/       # Affiches de spectacles
├── musique/       # Photos et affiches de concerts
└── divers/
```

Donner au fichier un nom simple, en minuscules, sans espace ni accent :
`portrait-mer.jpg`, `affiche-micmacs.jpg`.

Garder la photo dans sa meilleure qualité : c'est l'original qui sert de source.
Les copies affichées sur le site sont générées automatiquement, plus légères.

## 2. Référencer l'image dans le contenu

Ouvrir `data/profile.ts` et indiquer le chemin logique de l'image :
`/images/` suivi du dossier et du nom du fichier.

```ts
// Dans la liste des photos
{ id: 24, url: "/images/portraits/nouveau-portrait.jpg", category: "Portrait", title: "Légende de la photo" },

// Ou pour l'affiche d'un film
image: "/images/cinema/affiche-nouveau-film.jpg",
```

## 3. Vérifier

```bash
npm run images   # régénère les copies affichées
npm run dev
```

`npm run dev` et `npm run build` lancent aussi la génération automatiquement :
il n'y a rien d'autre à faire.

## Tailles conseillées

| Usage | Largeur conseillée |
| --- | --- |
| Portraits (galerie, accueil) | 1200 à 2000 px |
| Affiches | 600 px au minimum |
| Photos de fond plein écran | 1900 px |

Une photo plus petite que l'espace qui lui est réservé s'affiche floue :
dans la visionneuse plein écran, elle est montrée à sa taille réelle, sans agrandissement.

## Recadrer une image

Le recadrage se règle dans `scripts/optimize-images.mjs`, à la liste `CROPS` :
on indique la part de chaque bord à retirer.

```js
'cinema/cinema-plateau.jpg': { top: 0.285, bottom: 0.343 },
```

L'original n'est jamais modifié. Modifier un recadrage change le nom des fichiers générés,
les visiteurs recevront donc bien la nouvelle version.

## Problèmes fréquents

**L'image n'apparaît pas.**
Vérifier que le fichier est bien dans `assets/images/` et que le chemin dans `data/profile.ts`
commence par `/images/`, puis relancer `npm run images`.

**L'image est floue.**
L'original est trop petit. Voir « Tailles conseillées ».

**Le nom du fichier contient un espace ou un accent.**
Renommer le fichier et mettre à jour le chemin dans `data/profile.ts`.
