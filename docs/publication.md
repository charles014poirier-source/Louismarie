# Mise en ligne du site — contrat des fonctions déployées

Ce document décrit la **publication telle qu'elle est déployée** : deux fonctions Supabase
(`publish` et `deploy-status`, archive du 17 décembre 2026), le workflow GitHub Actions
`publish.yml`, et l'écran « Mise en ligne du site » de l'administration. Il dit ce que fait
chacun, ce qu'il refuse, ce qu'il faut configurer, et comment reprendre la main quand une
publication ne se termine pas.

- Site : export statique Next.js, hébergé sur Cloudflare Pages (projet `louismarie`, en dépôt
  direct, branche de production `main`). Le site public ne contient aucun secret et n'appelle
  jamais ces fonctions.
- Workflow : [`.github/workflows/publish.yml`](../.github/workflows/publish.yml), dépôt
  `charles014poirier-source/Louismarie`, branche `main`.
- Base : projet Supabase « Louis Marie test ». La ligne unique `site_state` (`id = 1`) porte
  l'état de publication.
- Sources de vérité : les fonctions et la migration sont **écrites et déployées hors de ce
  dépôt**. Le dossier [`supabase/`](../supabase/README.md) en garde des copies de référence
  (non compilées, non déployées d'ici ; la migration y est marquée « déjà appliquée »).
  [`lib/publication-contract.mjs`](../lib/publication-contract.mjs) est la reprise testable de
  leurs décisions, utilisée par les tests et par l'administration.

## 1. Vue d'ensemble

```
Administration (/admin)                  Supabase                        GitHub Actions                  Cloudflare Pages
──────────────────────                    ────────                        ──────────────                  ────────────────
« Publier les modifications »
  └─ POST publish { publication_id } ──▶  publish (session administrateur)
                                              ├─ revendique la demande (site_state = requested)
                                              └─ déclenche le workflow ───────▶ publish.yml
                                                                                 ├─ POST deploy-status « building » ─▶ deploy-status (appel signé)
                                                                                 ├─ tests, build (compte publisher)
                                                                                 ├─ relit le contenu (instantané)
                                                                                 ├─ note la version en ligne
                                                                                 ├─ pages deploy ./out ────────────────────────────────▶ nouvelle version
                                                                                 ├─ confirme que le site sert cette publication
                                                                                 │    └─ sinon : retour instantané ─────────────────────▶ version précédente
                                                                                 └─ POST deploy-status « success » ou « failed » ────▶ deploy-status (appel signé)
Administration : relit site_state toutes les 20 s ◀────────────────────────────── site_state
```

Trois règles à retenir :

1. **Un `200` de `publish` veut dire « demande enregistrée », jamais « site en ligne ».** L'état
   réel est celui de `site_state`, que l'administration relit.
2. **Le workflow reçoit l'identifiant de la demande et n'en fabrique jamais un.** La demande est
   enregistrée dans la base avant tout déclenchement ; un `building` pour un identifiant inconnu
   est refusé.
3. **Une publication terminée (`success`, `failed`) ne s'écrase pas.** Un retour arrière décidé
   après coup est une opération à part (§ 12), qui ne passe pas par `deploy-status`.

## 2. Déroulé d'une publication

1. **Demande.** Le bouton « Publier les modifications » de `/admin` crée un identifiant (UUID v4,
   dans le navigateur) et appelle `publish` avec (§ 4). La base l'enregistre en `requested`.
2. **Début.** Le workflow envoie `building` à `deploy-status` **avant toute construction**
   (§ 5). Si la fonction refuse, la publication s'arrête là : rien n'est construit ni envoyé.
3. **Tests** (`npm test`) puis **construction** (`npm run build`, `CONTENT_SOURCE=supabase`) :
   le contenu publié et ses médias sont lus dans Supabase avec le compte « publisher », et lui
   seul. Une ligne incomplète, une image manquante ou une variante illisible font échouer le
   build : rien n'est envoyé.
4. **Instantané vérifié** (`scripts/verify-snapshot.ts`) : toutes les tables sont relues et leur
   empreinte comparée à celle de l'état construit. Une modification enregistrée pendant la
   construction annule la publication.
5. **Contrôle de `out/`** (`check-public-output.ts --prune --strict`) : rien que le site public
   et ses médias cités, aucun secret.
6. **Version en ligne notée** (`rollback-deployment.mjs remember`) : déploiement actuel et fiche
   servie (`/build-info.json`), pour pouvoir y revenir.
7. **Envoi** sur Cloudflare Pages (`wrangler pages deploy ./out`, branche `main`).
8. **Confirmation** (`confirm-deployment.mjs`) : l'API Cloudflare déclare le déploiement réussi
   en production pour le commit attendu ; le déploiement puis l'adresse publique servent la
   fiche de ce build (empreinte du contenu **et** identifiant de la publication) ; chaque page
   exportée répond 200.
9. **Si la confirmation échoue alors que la nouvelle version est en ligne** :
   `rollback-deployment.mjs restore` rend la version notée à l'étape 6 et vérifie que le site
   public la sert de nouveau.
10. **Résultat**, quel que soit le déroulé : `success` seulement après l'étape 8 ; sinon `failed`,
    avec la raison en clair dans `site_state.last_deploy_detail` (300 caractères au plus) — y
    compris « le site est revenu à la version précédente ».

## 3. Identifiants et statuts

### Trois identifiants, à ne pas confondre

| Identifiant | Format | Créé par | Où il vit |
| --- | --- | --- | --- |
| `publication_id` | UUID v4, en minuscules | l'administration (bouton « Publier ») | entrée du workflow, `build-info.json`, `site_state.publication_id` |
| exécution GitHub | chaîne de chiffres | GitHub (`GITHUB_RUN_ID`) | `site_state.github_run_id`, lien vers le journal |
| déploiement Cloudflare | UUID (36 caractères) | Cloudflare, renvoyé par l'étape d'envoi (`pages-deployment-id`) | `site_state.cloudflare_deployment_id`, `site_state.last_deploy_id` |

L'administration les montre, lorsqu'ils sont connus, sous « Suivi de la dernière publication ».

À ne pas confondre avec l'identifiant du déploiement : son **préfixe court** (ses 8 premiers
caractères, aussi la première étiquette de son adresse `https://<préfixe>.<projet>.pages.dev`)
et son **adresse** (sortie `deployment-url`). Les scripts n'utilisent que l'identifiant complet :
`confirm-deployment.mjs` le valide avant tout appel, relit le déploiement par l'API et vérifie
que l'adresse attribuée porte son préfixe (`scripts/lib/deployment.mjs`). Aucun identifiant n'est
jamais déduit de la liste des déploiements.

### Statuts de `site_state.last_deploy_status`

| Statut | Affichage | Sens |
| --- | --- | --- |
| `idle` | Aucune publication en cours | jamais publié, ou état remis à zéro |
| `requested` | Publication demandée | demande enregistrée, workflow pas encore démarré |
| `building` | Publication en cours | le workflow a annoncé son début |
| `success` | Site à jour | déploiement confirmé |
| `failed` | Échec de la dernière publication | arrêté, raison affichée dessous |

La base écrit `failed`, jamais `failure`. Toute autre valeur est affichée telle quelle.

`published_snapshot_at` date la mise en ligne **de l'heure de la demande**, par prudence : une
modification enregistrée après le clic reste signalée comme non publiée, même si le build l'a
emportée.

## 4. Fonction `publish` — demander la mise en ligne

`POST /functions/v1/publish`, appelée par l'administration avec la **session de
l'administrateur** (jeton vérifié par la passerelle : `verify_jwt = true`).

```json
{ "publication_id": "6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5" }
```

### Ce qu'elle vérifie, dans l'ordre

| Contrôle | Réponse |
| --- | --- |
| origine de l'appel absente de la liste (voir plus bas) | `403 origin_not_allowed` |
| `OPTIONS` (contrôle CORS du navigateur) | `204` |
| autre méthode que `POST` | `405 method_not_allowed` |
| session absente ou invalide | `401 unauthorized` |
| compte anonyme, ou rôle `app_metadata.role` différent de `admin` | `403 forbidden` |
| `GITHUB_PUBLISH_TOKEN` absent, ou `DEPLOY_STATUS_SECRET` de moins de 32 octets | `503 publication_not_configured` |
| corps de plus de 2048 caractères | `413 payload_too_large` |
| identifiant absent, mal formé (UUID v4 strict) | `400 invalid_publication_id` |

Origines autorisées : `https://louismarie.pages.dev`, `http://localhost:4173`,
`http://localhost:3000`, plus celles du secret `PUBLISH_ALLOWED_ORIGINS` (séparées par des
virgules). Les trois premières sont **dans le code de la fonction** : les retirer demande sa
redéploiement par son auteur. Un autre domaine pour l'administration (domaine personnalisé) se
rajoute par `PUBLISH_ALLOWED_ORIGINS`.

### La décision de la base (`claim_publication`)

Un seul appel décide, ligne verrouillée pendant l'opération :

| Situation de `site_state` | Décision | Réponse |
| --- | --- | --- |
| ligne absente | `missing` | `500 state_unwritable` |
| **même identifiant**, état `requested` ou `building` | `duplicate` | `200` : demande déjà enregistrée, rien de nouveau |
| **même identifiant**, publication terminée | `finished` | `409 publication_already_finished` |
| état `building`, ou `requested` demandée il y a **moins de 40 minutes** | `busy` | `409 publication_in_progress` |
| une demande a été faite depuis **moins de 60 secondes** | `rate_limited` | `429 publication_rate_limited` |
| sinon | `claimed` | la demande est écrite, le workflow est déclenché |

`claimed` écrit : `publication_id`, `publish_requested_at = now()`,
`last_deploy_status = 'requested'`, `github_run_id = null`, `cloudflare_deployment_id = null`,
`last_deploy_detail = null`.

`duplicate` est là pour la **relance réseau** : si le navigateur n'a pas reçu la réponse, il
reprend le même identifiant et la demande n'est pas comptée deux fois.

### Le déclenchement de GitHub, après `claimed`

`POST https://api.github.com/repos/charles014poirier-source/Louismarie/actions/workflows/publish.yml/dispatches`
avec `{ "ref": "main", "inputs": { "publication_id": "<identifiant>" } }`.

| Issue | État laissé dans la base | Réponse |
| --- | --- | --- |
| GitHub accepte | `requested` | `200 { publication_id, status: "requested" }` |
| GitHub refuse (statut inférieur à 500) | `failed`, détail « GitHub a refusé la demande de publication. » | `502 github_unreachable` |
| erreur côté GitHub (500 ou plus) | `requested` (conservé, pour ne pas déclencher deux fois) | `502 github_unreachable` |
| pas de réponse du tout | `requested` (la demande a peut-être été transmise) | `502 github_dispatch_uncertain` |

### Ce qu'affiche l'administration

| Réponse | Message |
| --- | --- |
| `200` | « Publication demandée : comptez 2 à 4 minutes… » |
| `401` | « Votre session a expiré : reconnectez-vous. » |
| `403 forbidden` | « Ce compte n'est pas autorisé à publier le site. » |
| `403 origin_not_allowed` | ce site n'est pas autorisé à demander la publication (origine) |
| `409 publication_in_progress` | « Une publication est déjà en cours… » |
| `409 publication_already_finished` | publication déjà terminée : l'état affiché est le bon |
| `429` | « attendre au moins une minute avant de recommencer » |
| `503` | « La publication n'est pas encore configurée côté serveur » |
| `502 github_dispatch_uncertain` | GitHub n'a pas répondu : ne pas relancer tout de suite, vérifier l'état et l'onglet Actions |
| `502 github_unreachable` | GitHub a refusé ou n'a pas répondu : vérifier l'état avant de relancer |
| pas de réponse | « Connexion impossible… » |

L'identifiant d'une demande restée sans réponse est conservé 40 minutes dans l'onglet du
navigateur : une relance reprend le même. Un refus définitif l'abandonne.

## 5. Fonction `deploy-status` — recevoir l'état

`POST /functions/v1/deploy-status`, appelée par GitHub Actions **sans jeton Supabase**
(`verify_jwt = false`) : la signature fait l'authentification. Référence côté workflow :
`scripts/lib/publication.mjs`, `scripts/report-deploy-status.mjs`.

### En-têtes de chaque appel

| En-tête | Valeur |
| --- | --- |
| `X-LMA-Timestamp` | heure Unix en secondes (10 à 12 chiffres), à moins de 5 minutes de l'horloge de la fonction |
| `X-LMA-Nonce` | 32 caractères hexadécimaux minuscules, tirés au hasard, **jamais réutilisés** |
| `X-LMA-Signature` | `sha256=` suivi de 64 caractères hexadécimaux minuscules |

Signature : `HMAC-SHA256(DEPLOY_STATUS_SECRET, "<horodatage>.<nonce>.<corps>")`, clé et message
en UTF-8, où `<corps>` est le corps de la requête **octet pour octet**. Nouvel horodatage et
nouveau nonce à **chaque tentative** (un appel rejoué avec le même nonce est refusé). Corps de
16 Ko au plus (`413 payload_too_large`).

### Corps

```json
{
  "publication_id": "6f1c2d3e-4a5b-4c6d-8e7f-90a1b2c3d4e5",
  "status": "building",
  "trigger": "workflow_dispatch",
  "commit": "<sha du commit construit>",
  "github": { "workflow": "publish.yml", "run_id": "1234567890", "run_attempt": 1, "run_url": "https://github.com/…/actions/runs/1234567890" },
  "cloudflare": { "project": "louismarie", "deployment_id": null, "deployment_url": null },
  "content_hash": "<sha256 du contenu construit>",
  "snapshot_hash": "<sha256 de l'état de la base construit>",
  "finished_at": null,
  "detail": null
}
```

Exigé pour tout appel (`400 invalid_payload` sinon) : `publication_id` (UUID v4),
`status` parmi `building`, `success`, `failed`, et **`github.run_id` : une chaîne de chiffres**.
Si `trigger`, `github.workflow` ou `cloudflare.project` sont présents, ils doivent valoir
`workflow_dispatch`, `publish.yml`, `louismarie`. `cloudflare.deployment_id` : absent, ou de 8 à
64 caractères (`A-Za-z0-9-`) ; le workflow y met l'identifiant complet du déploiement (UUID).
`detail` : 300 caractères au plus, jamais de secret.
`finished_at` : date interprétable.

Pour `success` en plus : `cloudflare.deployment_id`, `finished_at`, et `content_hash` et
`snapshot_hash` (64 caractères hexadécimaux chacun).

### La décision de la base (`record_deploy_callback`)

Le nonce est consommé **avant** la décision : un appel refusé ne rend pas son nonce, une reprise
en génère donc un nouveau.

| Situation | Décision | Réponse |
| --- | --- | --- |
| nonce déjà reçu | `replay` | `401` |
| `success` sans déploiement, sans date de fin, ou fin de plus de 5 minutes dans le futur | `invalid` | `400` |
| ligne absente, ou `publication_id` différent de celui en base | `stale` | `409` |
| une exécution GitHub est déjà notée, et c'en est une autre | `wrong_run` | `409` |
| publication terminée : même statut, même exécution, même déploiement | `duplicate` | `200` |
| publication terminée : autrement | `finished` | `409` |
| `building`, état `requested` ou `building` | `accepted` | `200` : écrit `building` et `github_run_id` |
| résultat alors que l'état n'est pas `building`, ou pour une autre exécution | `wrong_transition` | `409` |
| `success` avec une fin antérieure à la demande | `invalid` | `400` |
| sinon | `accepted` | `200` |

`accepted` écrit `last_deploy_status`, `github_run_id`, `cloudflare_deployment_id` ; sur
`failed`, `last_deploy_detail` ; sur `success`, `last_published_at = finished_at`,
`published_snapshot_at = publish_requested_at`, `last_deploy_id`.

`duplicate` protège la relance : si la première tentative a abouti sans que le workflow le sache,
sa reprise (nouveau nonce) est acceptée sans rien changer.

### Réaction du workflow

Toute réponse autre que `2xx` **arrête la publication** — un 404 (fonction absente) ou un 409
n'est jamais pris pour un succès.

| Réponse | Effet |
| --- | --- |
| `200` | la publication continue |
| `400` | échec : relancer ne servirait à rien |
| `401` | échec : secret partagé, horloge du runner ou nonce à vérifier |
| `409` | échec : la publication n'est pas celle en cours, ou son résultat est déjà écrit |
| `404`, `405`, `413` | échec : fonction absente ou mal appelée |
| `503 publication_not_configured` | échec : `DEPLOY_STATUS_SECRET` absent ou trop court dans Supabase |
| `5xx`, réseau | trois tentatives, puis échec |

L'appel `building` a lieu en tout premier : s'il est refusé, **la demande reste `requested`**
jusqu'à son expiration (40 minutes). C'est voulu : rien n'est construit sans état transmis.

## 6. Ce que fait le workflow

- **Déclenchement** : `workflow_dispatch` uniquement, jamais après un `push` ni un
  `repository_dispatch`. L'entrée `publication_id` est obligatoire ; un identifiant mal formé
  arrête l'exécution avant tout appel.
- **Un seul groupe de concurrence** (`publication`, `cancel-in-progress: false`) : les
  publications se suivent, ne se chevauchent pas et ne s'annulent pas entre elles.
- **Aucun identifiant administrateur** : le contenu est lu avec le compte « publisher »
  (`SUPABASE_PUBLISHER_*`) ; dans GitHub Actions, tout autre rôle est refusé. Aucune clé de
  service.
- **Actions figées** par leur empreinte, `persist-credentials: false`, `permissions: contents:
  read`, délai maximal de 30 minutes.
- **Aucun secret dans les journaux** : les scripts n'affichent ni jeton, ni secret, ni signature.

## 7. Ce que fait l'administration

- L'état affiché est **celui de la base** (`site_state`), jamais la réponse de `publish`.
- Pendant une publication (`requested` ou `building`), `site_state` est relu toutes les 20
  secondes, sans recharger la page ; à la fin, tout est relu pour montrer ce qui reste à mettre
  en ligne.
- Le bouton est inactif pendant la demande et pendant toute la publication (« Publication en
  cours… »), ainsi que quand il n'y a rien à publier.
- Après un échec, la raison (`last_deploy_detail`) est affichée sous l'état.
- Une publication « en cours » depuis plus de 40 minutes est signalée. Une demande
  (`requested`) a alors expiré : le bouton redevient actif et on peut relancer. Une construction
  (`building`) ne se libère pas d'elle-même : le bouton reste inactif (§ 11).
- « Modifications non publiées » compte les lignes modifiées depuis `published_snapshot_at`.

## 8. Secrets et variables

Règles : aucun secret dans le code ni dans une variable `NEXT_PUBLIC_` ; aucun identifiant
administrateur ni clé `service_role` dans GitHub Actions ; les secrets des fonctions restent dans
Supabase, ceux du workflow dans GitHub.

### Supabase — Project Settings → Edge Functions → secrets

| Nom | Requis | Rôle |
| --- | --- | --- |
| `GITHUB_PUBLISH_TOKEN` | oui | jeton GitHub « fin » du dépôt `charles014poirier-source/Louismarie` : permission **Actions : lecture et écriture** (Metadata : lecture, automatique). Sert uniquement à déclencher `publish.yml`. |
| `DEPLOY_STATUS_SECRET` | oui | valeur aléatoire d'**au moins 32 octets** (par ex. `openssl rand -base64 48`), **identique** au secret GitHub du même nom. Vérifie la signature des appels à `deploy-status`. |
| `PUBLISH_ALLOWED_ORIGINS` | non | origines ajoutées à la liste de `publish`, séparées par des virgules. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | automatiques | fournies par Supabase aux fonctions ; les fonctions les lisent, jamais le site. |

La clé de service ne sort jamais de Supabase, et le catalogue des politiques de la base n'est
pas lisible depuis un compte ordinaire : d'où le contrôle réel de l'étape 3 de la section 9.

### GitHub — Settings → Secrets and variables → Actions

Secrets (au niveau du dépôt, ou de l'environnement `production` que le workflow déclare) :

| Nom | Rôle |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | jeton Cloudflare, permission *Cloudflare Pages : Edit* (envoi **et** retour arrière) |
| `CLOUDFLARE_ACCOUNT_ID` | identifiant du compte Cloudflare |
| `SUPABASE_PUBLISHER_EMAIL` et `SUPABASE_PUBLISHER_PASSWORD` | compte « publisher » (§ 9) — ou `SUPABASE_PUBLISHER_ACCESS_TOKEN` à la place |
| `DEPLOY_STATUS_SECRET` | la même valeur que le secret Supabase |

Variables (valeurs publiques, elles finissent dans les fichiers du site) :

| Nom | Rôle |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | adresse du projet Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | clé *publishable* (conçue pour être publique) |
| `NEXT_PUBLIC_SITE_URL` | facultatif (`https://louismarie.pages.dev` par défaut) |
| `NEXT_PUBLIC_CONTACT_ENDPOINT` | facultatif : fonction qui reçoit les messages du formulaire de contact |

### Avant la première publication

Le workflow doit exister sur la branche `main` : GitHub ne permet de déclencher `publish.yml`
par l'API que si le fichier s'y trouve, et le build part de `main`. Tout ce qu'une publication
doit emporter (code, scripts, `supabase/`) est donc à committer et à pousser **avant**.

## 9. Compte technique « publisher »

Ce compte sert **au build seulement** : lire le contenu publié et la médiathèque. Il n'édite
rien, ne lit pas les messages, ne publie pas (il apparaît comme « Lecture seule » dans
l'administration).

1. **Créer le compte** : Authentication → Users → *Add user* → *Create new user*. Adresse
   e-mail réservée à cet usage (pas une boîte personnelle), mot de passe long généré par un
   gestionnaire de mots de passe, **Auto Confirm User** coché (pas d'allers-retours de
   validation : le build se connecte par mot de passe).
2. **Donner le rôle** : `app_metadata.role = "publisher"`, et rien d'autre. À faire par
   l'auteur du SQL (SQL Editor) :
   ```sql
   update auth.users
   set app_metadata = app_metadata || '{"role": "publisher"}'::jsonb
   where id = '<identifiant du compte>';
   ```
3. **Vérifier les droits** : la base connaît le rôle (`public.is_publisher()`), mais seuls des
   essais réels disent si chaque table et le bucket `media` sont lisibles par lui. Avec le compte
   déclaré dans l'environnement ou `.env.local` (fichier ignoré par git) :
   ```sh
   npm run check:publisher
   ```
   Le script ouvre la session, exige le rôle `publisher` exactement, lit chaque table de
   contenu, liste le bucket, télécharge une variante, et vérifie que les **messages** et la
   **demande de publication** lui sont refusés. Rien n'est écrit ; aucune valeur n'est affichée.
   Toute ligne « À RÉSOUDRE » est à traiter avec l'auteur du SQL.
4. **Ranger les identifiants dans GitHub** : secrets `SUPABASE_PUBLISHER_EMAIL` et
   `SUPABASE_PUBLISHER_PASSWORD`.

Jamais : donner ce compte pour rôle `admin`, s'en servir dans l'administration, ou poser son mot
de passe dans le code.

## 10. Demandes simultanées, attente, expiration

- **Double clic** : la seconde demande porte le même identifiant, la base répond `duplicate`
  (`200`), rien n'est déclenché deux fois.
- **Pendant une publication** (`requested` depuis moins de 40 minutes, ou `building`) : une autre
  demande reçoit `409 publication_in_progress`.
- **Cadence** : au plus une demande par minute (`429`).
- **Une demande `requested` expire 40 minutes après elle-même** : une nouvelle demande est alors
  acceptée. Si le workflow de l'ancienne demande démarre tard, son `building` est refusé
  (`stale`) et il s'arrête, sans rien envoyer.
- **Une construction `building` n'expire jamais seule** (§ 11).
- **Exécutions en attente** : une seule à la fois. Si une troisième est déclenchée alors qu'une
  deuxième attend, GitHub remplace celle qui attend (annulée sans s'exécuter, donc sans écrire
  d'état) — cela n'arrive pas par l'administration, qui ne peut pas demander pendant une
  publication.

## 11. Récupération manuelle

À faire **après** avoir regardé l'onglet *Actions* de GitHub et *Cloudflare Pages* :
l'exécution a-t-elle tourné, où s'est-elle arrêtée, un déploiement a-t-il été créé ?

| État | Ce qui se passe | Que faire |
| --- | --- | --- |
| `requested` depuis plus de 40 minutes | le workflow n'a pas démarré, ou son `building` a été refusé (secret partagé, configuration) | corriger la cause, puis **relancer depuis l'administration** (la demande a expiré, une nouvelle est acceptée) |
| `building` depuis plus de 40 minutes | l'exécution s'est arrêtée sans transmettre de résultat (annulée, runner perdu, délai dépassé, réseau) | si le site en ligne est sain : **relancer la même exécution** depuis GitHub (*Re-run jobs*). Même exécution, même publication : le `building` est de nouveau accepté, la publication reprend et se termine normalement |
| `building`, et un déploiement non confirmé est en ligne | le workflow s'est arrêté entre l'envoi et la confirmation | **revenir d'abord à la version précédente** (§ 12), puis relancer l'exécution |
| `building` sans exécution relançable | — | remise à zéro **par l'auteur du SQL**, après coordination — par exemple : `update public.site_state set last_deploy_status = 'failed', last_deploy_detail = 'Construction interrompue : récupération manuelle.' where id = 1 and last_deploy_status = 'building';` — puis publier à nouveau depuis l'administration |

Une publication relancée construit le contenu **au moment de la relance** (pas celui de la
demande initiale) ; `published_snapshot_at` reste à l'heure de la demande, par prudence.

## 12. Retour à la dernière version fonctionnelle

### Automatique, pendant la publication

Si l'envoi a réussi mais que la confirmation échoue (une page ne répond pas 200, la fiche servie
n'est pas celle du build, délai dépassé), le workflow appelle `rollback-deployment.mjs restore` :
l'API Cloudflare rend instantanément la version notée avant l'envoi, puis le site public doit
servir de nouveau sa fiche et ses pages répondre 200. Le résultat transmis est `failed`, avec la
raison ; si le retour échoue lui-même, la raison invite à intervenir dans Cloudflare Pages.

### À la main, après coup

1. **Depuis Cloudflare** (le plus simple) : *Workers & Pages* → projet `louismarie` →
   **Deployments** → menu « ⋯ » du déploiement précédent fonctionnel → **Rollback to this
   deployment**. Instantané, sans reconstruction.
2. **Par script** (même opération, avec vérification) :
   ```sh
   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… node scripts/rollback-deployment.mjs          # simulation
   CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… node scripts/rollback-deployment.mjs --apply   # retour + vérification
   ```
   Sans `DEPLOYMENT_ID`, la version visée est la dernière version de production réussie avant
   celle en ligne. `DEPLOYMENT_ID` désigne une version par son identifiant complet (UUID).

**Après un retour manuel, la base n'est pas prévenue** : `deploy-status` refuse toute modification
d'une publication terminée (`409 finished`). L'administration continue donc de montrer la
dernière publication comme réussie, et son compte des modifications non publiées devient faux
(trop bas) : ne pas s'y fier pendant cet intervalle. Deux suites possibles :

- **Le cas normal** : corriger la cause (contenu depuis l'administration, ou code sur `main`),
  puis **publier de nouveau**. La nouvelle publication reconstruit tout et l'état redevient
  exact.
- **Si l'intervalle doit durer** : demander à l'auteur du SQL une réconciliation de `site_state`
  (statut, détail, `published_snapshot_at`) — une procédure distincte, à coordonner avec lui.

## 13. En local

```sh
npm test                                        # contrat, signature, décisions, refus, retour arrière
npm run check:publisher                          # le compte « publisher » lit le site, et rien de plus
npm run check:output -- --prune --strict         # comme dans le workflow : out/ propre, aucun secret
node --import tsx scripts/verify-snapshot.ts     # après un build en mode supabase : le contenu a-t-il bougé ?
node scripts/rollback-deployment.mjs             # à la main : simulation ; --apply pour exécuter
```

Sont couverts par `tests/publish-workflow.test.ts` : identifiant strict, appels signés acceptés
par la fonction, décisions de la base (demande, début, résultat, exécution concurrente, rejeu,
publication terminée), cadence et expiration, structure du workflow (entrée obligatoire, aucun
déclenchement sur `push`, aucun secret d'administration, retour arrière), choix de la version de
retour.
