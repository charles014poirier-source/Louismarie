# Modifier les contenus depuis l'administration

L'espace `/admin` lit et écrit les lignes de la base avec la session du compte connecté. Les
politiques RLS de Supabase décident en dernier ressort ; l'interface empêche les erreurs visibles
et traduit en clair tout refus de la base.

## Ce qui est activé

Dans chaque rubrique du menu, pour chaque liste décrite dans `lib/admin/schema.ts` :

| Action | Où | Détail |
| --- | --- | --- |
| **Ajouter** | bouton de l'en-tête de liste | la nouvelle ligne naît **en brouillon** (invisible sur le site public) et se place en fin de liste ; elle reçoit son identifiant de l'interface, la base n'en fabrique pas |
| **Modifier** | bouton de la ligne, ou de la fiche | formulaire prérempli ; ce qui est verrouillé après création (chemin d'une page, type d'une catégorie, réseau social) ne se change plus |
| **Supprimer** | bouton de la ligne | demande de confirmation nommant la ligne ; le focus est sur « Annuler » ; Échap ferme sans rien faire |
| **Réorganiser** | « Monter » / « Descendre » | échange de deux lignes voisines ; si la base refuse le second échange, le premier est remis en place |
| **Publier / Passer en brouillon** | bouton de la ligne | sans confirmation : rien ne part sur le site avant une publication |
| **Choisir une image** | champ « Image » du formulaire | aperçus de la médiathèque, avec recherche par nom de fichier ou texte alternatif |

Fiches uniques (`Identité`, `Réglages du site`, `Textes de la page Musique`, `Bloc du réseau
social`) : modification seulement, ni création ni suppression.

## Importer une photographie (rubrique Images → « Ajouter une image »)

Tout se passe dans le navigateur, **avant toute écriture** :

1. **Choix** du fichier (JPEG, PNG, WebP, AVIF ; 25 Mo au maximum), par le sélecteur ou un
   glisser-déposer.
2. **Préparation** : décodage (orientation de l'appareil photo appliquée), réduction en variantes
   — les mêmes largeurs que le reste du site (96 à 1280 px, 1920 et 2560 px pour les grandes
   images, jusqu'à la largeur d'origine plafonnée à 2560 px) —, compression en WebP de qualité 80
   (JPEG sur les navigateurs qui ne savent pas encoder du WebP). Réduction par étapes, sans
   escaliers.
3. **Prévisualisation** : aperçu de l'image, dimensions, poids avant et après, liste des variantes
   avec leur poids. On clique sur l'aperçu pour placer le **point de recadrage** ; on saisit le
   texte alternatif et la légende.
4. **Envoi**, après confirmation : les fichiers partent l'un après l'autre vers le dossier privé
   `images/<identifiant>` (jamais d'écrasement : un nom déjà pris est un refus), puis la ligne
   `images` est écrite — seulement quand tous les fichiers sont en place. Si l'écriture échoue,
   les fichiers déjà envoyés sont retirés.

- **Permissions** : seuls les comptes administrateurs voient le bouton ; l'envoi et l'écriture
  restent soumis aux politiques de la base, et un refus est dit en clair (« Votre compte n'est
  pas autorisé à déposer des images dans la médiathèque »).
- **Cohérence** : les colonnes `width`, `height` et `variants` décrivent les fichiers réellement
  envoyés ; la base n'accepte que `webp` ou `jpeg` comme format.
- **Suppression d'une image** : la ligne d'abord (les usages la protègent), puis ses fichiers. Si
  la médiathèque refuse l'effacement, la liste est à jour et l'écart est signalé.

Les aperçus de la médiathèque utilisent des **adresses signées d'une heure, renouvelées avant
leur terme** sans recharger la page ; un aperçu qui cesse de s'afficher est signé à nouveau à la
volée.

## Ce qui protège les données

- **Images encore utilisées** : « Supprimer » est proposé, la confirmation nomme chaque usage
  (« Films et séries « GRÉGOIRE MOULIN… » ») et reste inactive tant que ces usages existent. La
  base refuserait de toute façon.
- **Catégories et réseaux sociaux utilisés** : même règle.
- **Colonnes gérées par la base** (`id`, `created_at`, `updated_at`, `category_kind`,
  `storage_folder`, dimensions et variantes d'une image) : jamais écrites par un formulaire.
- **Champs** : obligatoires signalés, adresses en `https` (ou chemin du site), format du point de
  recadrage (`50% 0%`), longueurs maximales, « une seule ligne » pour une information affichée en
  texte — règles que la base impose aussi.
- **Messages** : chaque réussite est annoncée (« Modification enregistrée : « … » »), chaque refus
  est expliqué sans texte technique (« Cette valeur existe déjà », « Votre compte n'est pas
  autorisé à faire cette modification »…).

## Ce qui n'est pas encore activé

- **Les messages reçus** restent en lecture seule (marquer comme lu, archiver : à venir).
- Remplacer le **fichier** d'une image déjà en place : la médiathèque refuse tout écrasement ; on
  ajoute une nouvelle image et on l'utilise à la place. Le remplacement par chemin versionné se
  fait côté machine (`npm run migrate:images`).

## Mettre le site en ligne (tableau de bord)

Rien de ce qui est enregistré ici n'apparaît sur le site public avant une publication : c'est le
bouton **« Publier les modifications »** du tableau de bord qui la demande.

- **« Publier les modifications »** envoie la demande au serveur ; le site est reconstruit et mis
  en ligne en 2 à 4 minutes. Le message « Publication demandée » veut dire cela : demande
  enregistrée, pas encore site à jour.
- **L'état affiché est celui du serveur**, relu toutes les 20 secondes pendant la publication,
  sans recharger la page : « Publication demandée », « Publication en cours », « Site à jour » ou
  « Échec de la dernière publication » — dans ce dernier cas, la raison s'affiche dessous.
- **Pendant la publication**, ne modifiez pas le contenu : la construction serait annulée
  (la raison s'affiche alors). Le bouton est inactif ce temps-là.
- **Refus** : chaque refus est dit en clair (session expirée, compte non autorisé, publication
  déjà en cours, serveur non configuré, GitHub injoignable…). Après un refus « GitHub n'a pas
  répondu », ne pas relancer tout de suite : regarder d'abord l'état affiché.
- **Plus de 40 minutes sans nouvelle** : une demande qui n'a pas démarré a expiré, on peut
  relancer ; une publication déclarée « en cours » ne se libère pas d'elle-même — prévenir
  l'administrateur technique (voir `docs/publication.md`, § 11).
- **« Suivi de la dernière publication »** donne les identifiants à rappeler à l'administrateur
  technique : la demande, l'exécution GitHub, le déploiement Cloudflare.

Le contrat complet (ce que font le serveur et le workflow, secrets, compte de construction,
retour à la version précédente) est dans [`docs/publication.md`](publication.md).

## En local

```sh
npm test                       # comprend tests/admin.test.ts (formulaires, écritures, protections)
npm run check:publisher        # le compte de construction « publisher » lit le site, et rien de plus
```
