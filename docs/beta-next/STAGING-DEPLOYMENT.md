# Procédure de déploiement staging — 1.4.0-beta.1

À exécuter **par le propriétaire**. Rien n'a été déployé ni exécuté contre un environnement distant par l'assistant.

## 0. Prérequis
- Un projet Supabase de **staging distinct de la production** (données de test uniquement).
- Un déploiement Vercel de **Preview** (ou un second projet Vercel) relié à la branche `release/1.4.0-beta.1`, avec des variables d'environnement **spécifiques au staging** (jamais celles de la production).
- Node 24 côté Vercel (Settings → General → Node.js Version).

## 1. Variables d'environnement (Vercel → Preview)
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (staging), `NEXT_PUBLIC_SITE_URL` / `NEXT_PUBLIC_APP_URL` (URL du staging), `CRON_SECRET` (valeur aléatoire propre au staging), `RESEND_API_KEY` (clé de test ou vide : sans clé le cron fonctionne en mode simulé « DRY_RUN »), `REMINDER_FROM_EMAIL`, `REMINDER_DAY_OF_MONTH`, variables Sentry si utilisées.
Supabase staging : Authentication → URL Configuration → *Site URL* et *Redirect URLs* = domaine du staging uniquement.

## 2. Base de données staging
1. Sauvegarde (`BACKUP-RESTORE.md`) si le staging contient des données à garder.
2. Vérifier l'état préalable puis appliquer **0021 → 0024** (`APPLY-MIGRATIONS.md`, sections 3 et 1).
3. Vérifications SQL de la section 4 d'`APPLY-MIGRATIONS.md`.
4. Comptes de test : créer à la main (Auth → Users) un compte fournisseur (profil `role = 'admin'`) et un compte détaillant relié à un détaillant de test, avec **des mots de passe forts et propres au staging**. Ne pas utiliser `npm run seed:local` : il refuse volontairement les bases non locales.

## 3. Déploiement du code
Pousser/relier la branche `release/1.4.0-beta.1`, laisser Vercel construire. Contrôler que le build passe (Node 24, `npm ci`).

## 4. Test de fumée manuel (staging)
| # | Vérification | Attendu |
|---|--------------|---------|
| 1 | `/login` avec le compte fournisseur | Dashboard fournisseur |
| 2 | `/retailer/stock` avec le fournisseur | redirigé vers `/supplier` |
| 3 | Créer une livraison, la poster, vérifier le stock du détaillant | stock augmenté |
| 4 | Détaillant : déclarer des ventes sur ce stock, puis (fournisseur) tenter d'annuler la livraison | annulation **refusée** (stock vendu) |
| 5 | Détaillant : ajustement négatif, historique visible | enregistré, message de confirmation visible |
| 6 | Fournisseur : créer un détaillant sans accès, puis le supprimer | succès |
| 7 | Fournisseur : supprimer un détaillant avec livraison | refusé avec message explicite |
| 8 | Export PDF/CSV d'un détaillant | fichier généré |
| 9 | Appel anonyme RPC `create_consignment` avec la clé publique (`curl`/REST) | `permission denied` |
| 10 | Cron : `curl -H "Authorization: Bearer <CRON_SECRET>" https://<staging>/api/cron/monthly-reminder` | 200 (`skipped` hors du jour configuré) ; sans en-tête : 401 |
| 11 | Navigation hors ligne après déconnexion (DevTools → Network → Offline) | aucune page connectée servie depuis le cache |
| 12 | Mobile (375 px) : parcourir stock, ventes, ajustements, dashboard | pas de défilement horizontal de la page |
| 13 | Invitation d'un nouveau détaillant par e-mail, définition du mot de passe | compte utilisable |

## 5. Critères de passage vers la production
Tous les points du test de fumée OK ; aucune erreur dans les logs Vercel/Sentry sur 24 h ; cron exécuté une fois avec code 200 ; décisions du propriétaire prises (voir `GO-NO-GO.md`) ; sauvegarde de production datée et contrôlée ; mots de passe des comptes réels changés.

## 6. Limites
Les suites `api`, `security` et `cron` de Playwright créent et suppriment des données avec la clé service : elles **refusent** de s'exécuter hors base locale. Sur le staging, utiliser le test de fumée ci-dessus ou lancer uniquement les E2E « lecture seule » avec des identifiants `E2E_*` dédiés (non recommandé tant que le seed n'est pas adapté).
