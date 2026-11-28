# GO / NO-GO — release 1.4.0-beta.1

> **Mise à jour 2026-11-28.** Ce document décrit l'état au 2026-11-24 et n'est plus à jour sur deux points : la release a été fusionnée dans `main` (la branche s'appelle `main`, pas `master` ; il n'y a plus ni branche `release/1.4.0-beta.1` ni PR en brouillon) ; les migrations 0001 à 0027 sont appliquées sur la base Supabase de production (vérifié le 2026-11-28 avec une requête en lecture seule). Restent ouverts : vérifier quel commit Vercel sert en production, sauvegarde de production datée et contrôlée (C2) et risque SEC-02 accepté.

Date : 2026-11-24 · Branche : `release/1.4.0-beta.1` · PR vers `master` ouverte en **brouillon**, non fusionnée.

## Verdict

| Cible | Décision | Pourquoi |
|-------|----------|----------|
| **Déploiement en staging** | **GO** | Toutes les barrières locales sont passées sur la branche **intégrée** (pas sur des branches séparées) ; la suite Playwright (48 tests) a passé deux fois de suite. Les correctifs critiques sont protégés par des tests dont l'efficacité a été prouvée par mutation. |
| **Production** | **NO-GO pour l'instant** | Rien n'a été exécuté contre un environnement réel : migrations non appliquées, politiques RLS de production non comparées, sauvegarde non faite, configuration Vercel non vérifiée, et un risque de sécurité hors release (mot de passe du compte admin) reste à lever par toi. |

## Preuves — branche intégrée, base Supabase locale vierge, Node 24.22.3

`npm run verify:local` (13 étapes, rapport dans `test-results/verify-local-report.md`) : **tout passe** lors de l'exécution finale. L'étape `npm ci` a été validée lors d'une exécution précédente du même script (omise ensuite avec `--skip-install` pour gagner du temps) ; les deux premières exécutions ont échoué à cause de bugs de l'orchestrateur lui-même (variable `Path` sous Windows, `NODE_ENV=development` hérité de `.env.local`), corrigés avant la passe finale.

| Barrière | Résultat |
|----------|----------|
| Installation reproductible (`npm ci`) | OK, 273 paquets, depuis le lockfile |
| Typecheck, build de production (Next 16.4.6) | OK |
| 24 migrations appliquées sur base vierge | OK |
| Tests de migrations (RLS partout, aucun RPC `SECURITY DEFINER` exécutable par anon hors helpers RLS, `search_path` fixé, privilèges de `delete_retailer_if_empty`, vue en `security_invoker`, ledger sans UPDATE) | 8/8 |
| Tests RLS | 14/14 |
| Tests de concurrence (double post, ventes concurrentes, post+cancel) | 6/6 |
| Tests RPC / ledger (SEC-01, BIZ-01, ARCH-02, idempotence) | 20/20 |
| Playwright sur le **serveur de production** (`next start`) : E2E métier, API admin (401/403/400/200, suppression atomique, limiteur), cron (auth Bearer, relance), sécurité navigateur (protection des routes, compte sans profil, Service Worker, modale accessible), responsive 375 px (10 pages) et zoom | 48/48 |
| `npm audit` | 0 critique, 0 haute, 5 modérées (voir risques) |

**Efficacité des tests (mutation)** : pour chacun des 12 correctifs, la version d'avant a été remise en place, et la suite concernée a échoué. Les 12 régressions sont détectées : SEC-01, BIZ-01, ARCH-02, migration 0024, OPS-01, OPS-02, AUTH-01, SEC-08, UX-02, UX-01, UX-05, ARCH-01/QUAL-01. Le baseline (branche intacte) : 48/48.

## Conditions pour passer en production (toutes à ta charge, dans cet ordre)

| # | Condition | Où |
|---|-----------|----|
| C1 | ~~Changer le mot de passe du compte admin et du compte détaillant réel~~ — **décision du propriétaire (2026-11-24) : les mots de passe ne sont pas remplacés.** Le risque SEC-02 est **accepté** (voir « Risques résiduels »). Il ne bloque plus le verdict, mais reste ouvert. | — |
| C2 | Sauvegarder la base et tester une restauration sur le staging | `BACKUP-RESTORE.md` |
| C3 | Comparer l'état réel des politiques RLS et de l'historique de migrations avec le dépôt (la migration 0011 a été partiellement appliquée une fois) | `APPLY-MIGRATIONS.md` §3 |
| C4 | Appliquer 0021 → 0024 sur le **staging**, puis déployer le code sur un Preview Vercel et dérouler le test de fumée | `APPLY-MIGRATIONS.md`, `STAGING-DEPLOYMENT.md` |
| C5 | Vérifier côté Vercel : Node 24, variables d'environnement, cron exécuté avec un code 200 (et non 401) | `STAGING-DEPLOYMENT.md` §1, §4 |
| C6 | Relire la PR et décider du merge (aucune fusion n'a été faite) | GitHub |
| C7 | Appliquer en production dans le même ordre (migrations d'abord, code ensuite) | `APPLY-MIGRATIONS.md` §2 |

## Décision à prendre (non bloquante si le risque est accepté)

**BIZ-02** — un détaillant peut toujours s'ajouter du stock par un ajustement positif sans validation. Spécification et tests prêts (`BIZ-02-SPEC.md`, `scripts/biz02-tests.ts`), **rien d'implémenté**. Cinq décisions D1–D5 à trancher.

## Risques résiduels connus

| Risque | Gravité | Traitement |
|--------|---------|------------|
| **SEC-02 — mots de passe des comptes réels non remplacés** : les valeurs ont été lisibles dans le dépôt et le restent dans l'historique git ; le compte admin a très probablement (déduction, non vérifiée) un mot de passe trivial | **élevée** | **Risque accepté par le propriétaire.** Réduit sans changer les mots de passe : activer la double authentification et les protections d'Auth dans Supabase, limiter l'accès au dépôt et aux jetons GitHub, surveiller les journaux d'authentification. Réévaluer si le dépôt est partagé ou rendu public. |
| 5 vulnérabilités modérées dans la chaîne de build du plugin Sentry (`glob`, `minimatch`), aucune en production ; pas de correctif amont | faible | acceptée, à réévaluer à chaque mise à jour Sentry |
| Limiteur de débit en mémoire (inefficace sur Vercel serverless) | moyenne | non traité ; à remplacer par un contrôle côté Vercel ou un stockage partagé |
| Le fournisseur peut encore insérer/supprimer directement dans le ledger (SEC-04) | moyenne | lié à BIZ-02 (D2) |
| Identifiants de test dans l'**historique** git | moyenne | réécrire l'historique demande ton autorisation explicite ; effacer les valeurs dans le code ne suffit pas, d'où C1 |
| Pas de CSP ; HSTS à confirmer sur domaine personnalisé | faible | amélioration P2 |
| Tests joués sur Windows, jeu de données de seed, base locale uniquement ; CI GitHub n'exécute que typecheck et build (pas les suites base de données) | moyenne | ajouter un job CI avec Supabase CLI ; rejouer sur staging |
| Non testés : lecteur d'écran, Lighthouse, appareils réels, envoi réel d'e-mails (clé Resend), configuration réelle Vercel/Supabase | moyenne | test de fumée staging |

## Retour arrière
Code : promouvoir le déploiement Vercel précédent. Base : voir `APPLY-MIGRATIONS.md` §5 (les 4 migrations sont non destructives et indépendantes). Ne pas restaurer la sauvegarde pour un simple bug applicatif.

## Ce que ce verdict ne couvre pas
Il ne vaut que pour le code et les migrations de cette branche, validés en local. Il ne dit rien de l'état réel de ta production, que je n'ai jamais interrogée.
