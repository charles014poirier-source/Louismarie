# Suivi du schéma et des fonctions Supabase

Ce dossier est la **copie de référence** du backend, tel qu'il a été écrit et déployé hors de ce
dépôt (archive « louismarie-publication-securisee », 17 décembre 2026). Il ne contient aucun
secret.

| Fichier | Rôle |
| --- | --- |
| `migrations/20261217190000_secure_publication_state_and_callbacks.sql` | migration **déjà appliquée** au projet « Louis Marie test » : à ne pas réexécuter |
| `functions/publish/index.ts` | fonction déployée : vérifie la session admin, enregistre la demande, déclenche le workflow |
| `functions/deploy-status/index.ts` | fonction déployée : reçoit les appels signés du workflow et écrit l'état |
| `config.toml` | vérification de jeton : oui pour `publish`, non pour `deploy-status` |

## Règles

- **Ne pas réexécuter la migration** sur ce projet : tout y existe déjà (vérifié en lecture le
  18 décembre 2026 : les quatre colonnes de `site_state` sont présentes, l'état est `idle`).
- **Ne pas déployer depuis ici** sans coordination avec qui écrit le backend : ces sources sont
  une copie, pas la source vivante. Elles sont exclues de la compilation TypeScript du site
  (`tsconfig.json`) et du dossier exporté.
- En cas d'évolution du backend : remplacer les copies, puis mettre à jour
  `lib/publication-contract.mjs` (port testable des décisions) et `tests/publish-workflow.test.ts`.

## Secrets lus par les fonctions (à créer dans Supabase, jamais ici)

| Secret | Fonction | Rôle |
| --- | --- | --- |
| `GITHUB_PUBLISH_TOKEN` | `publish` | jeton GitHub fin, *Actions : lecture et écriture*, limité au dépôt |
| `DEPLOY_STATUS_SECRET` | `publish`, `deploy-status` | secret partagé avec GitHub Actions, 32 octets aléatoires au moins |
| `PUBLISH_ALLOWED_ORIGINS` (facultatif) | `publish` | origines supplémentaires autorisées, séparées par des virgules (domaine personnalisé) |

`SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY` sont fournis automatiquement aux fonctions.

Le contrat complet (requêtes, réponses, décisions, récupération manuelle) est dans
[`docs/publication.md`](../docs/publication.md).
