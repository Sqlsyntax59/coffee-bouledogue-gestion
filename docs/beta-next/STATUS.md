# STATUS — Phase 2 : consolidation et préparation bêta

> **Mise à jour 2026-11-28.** Ce document décrit l'état au 2026-11-24 et n'est plus à jour sur deux points : la release a été fusionnée dans `main` (la branche s'appelle `main`, pas `master` ; il n'y a plus ni branche `release/1.4.0-beta.1` ni PR en brouillon) ; les migrations 0001 à 0027 sont appliquées sur la base Supabase de production (vérifié le 2026-11-28 avec une requête en lecture seule). Restent ouverts : vérifier quel commit Vercel sert en production, sauvegarde de production datée et contrôlée (C2) et risque SEC-02 accepté.

**Statut : BLOCKED (intervention humaine requise pour passer en staging/production).**
Tout ce qui pouvait être fait localement, sans accès distant et sans décision métier, est terminé et validé. Mis à jour le 2026-11-24.

## Livré

| Phase | Résultat |
|-------|----------|
| 1. Consolidation Git | Branche `release/1.4.0-beta.1` construite depuis `master` par 16 fusions sans conflit, dans l'ordre des dépendances ; commits redondants identifiés (les branches sont empilées : un même commit apparaît dans plusieurs) ; `beta/v1.3.0-beta` analysée : uniquement des mises à jour de dépendances dans les plages, reprises par `npm update` ; version retenue **1.4.0-beta.1** ; `master` intact. |
| 2. Environnement reproductible | Node 24 (`.nvmrc`, CI, `engines >=22 <27` + `engine-strict`) ; Docker + Supabase local vérifiés ; `npm run seed:local` autonome ; plus de compte ni nom de production dans les E2E ; seeds et suites protégés contre toute base distante ; `.gitignore` vérifié ; `supabase/.temp` (projet de production) désindexé ; `AGENTS.md` examiné (conseils Next.js génériques, regénéré par `next dev`) et conservé ; `NODE_ENV=development` retiré de `.env.example` (il cassait `next build`). |
| 3. Règles métier | BIZ-02 : spécification (`BIZ-02-SPEC.md`) et 16 scénarios de test (`scripts/biz02-tests.ts`, désactivés) prêts ; **aucune règle modifiée**. |
| 4. Validation globale | `npm run verify:local` : 13 étapes, **toutes OK** lors de l'exécution finale sur la branche intégrée (Playwright 48/48 confirmé une seconde fois pendant la vérification par mutation) ; 48 tests Playwright, 8 tests migrations, 14 RLS, 6 concurrence, 20 RPC ; vérification par mutation : 12 correctifs sur 12 détectés. |
| 5. Release | Changelog 1.4.0-beta.1 ; `APPLY-MIGRATIONS.md`, `BACKUP-RESTORE.md`, `STAGING-DEPLOYMENT.md` ; rapport `GO-NO-GO.md` (**GO staging / NO-GO production**) ; PR vers `master` en brouillon. |

## Anomalies trouvées pendant cette phase
- **Migration 0024** ajoutée : `statement_lines` et `ledger_statement_lines` restaient exécutables par anon (détecté par le nouveau test des migrations ; gardes internes présentes, donc défense en profondeur).
- **Build cassé par `NODE_ENV=development`** (venu de `.env.example`) : corrigé et protégé dans l'orchestrateur.
- **Boucle de redirection AUTH-01** : confirmée par mutation (le test échoue avec l'ancien proxy), alors qu'elle n'avait été que déduite avant.

## Actions humaines nécessaires (présentées une seule fois)
1. ~~Changer les mots de passe du compte admin et du compte détaillant réel~~ : **le propriétaire a décidé de ne pas les remplacer (2026-11-24)** ; risque SEC-02 accepté et tracé dans `GO-NO-GO.md`.
2. Fournir/ créer un **Supabase de staging** et un déploiement Vercel Preview ; suivre `STAGING-DEPLOYMENT.md`.
3. Sauvegarder la base (`BACKUP-RESTORE.md`) avant toute migration.
4. Appliquer 0021 → 0024 sur le staging, puis la production (`APPLY-MIGRATIONS.md`).
5. Trancher BIZ-02 (D1 à D5) si tu veux l'implémenter.
6. Relire la PR et décider du merge. Aucun merge, déploiement, migration distante, réécriture d'historique ni changement d'identifiant réel n'a été fait.

## Pour reprendre
```
nvm use 24                      # ou tout Node 22-26 ; 24 LTS recommandé
npm ci
# Docker Desktop lancé, .env.local pointant vers http://127.0.0.1:54321 (clés affichées par `npx supabase start`)
npm run verify:local            # validation complète, rapport dans test-results/verify-local-report.md
```
Sans accès distant, il n'y a plus de tâche indépendante à réaliser : les suites suivantes dépendent de ces actions.

## Avancement au 2026-11-25 (reprise)

| Branche | Contenu | État |
|---------|---------|------|
| `release/1.4.0-beta.1` | correctifs audit + migrations 0021–0024 + seed de démo local | validée en local, PR #2 en brouillon vers `master` |
| `design/carbon-amber` | refonte visuelle Carbon & Amber (alignée sur l'image de référence), `docs/beta-next/DESIGN-SYSTEM.md` | validée en local (Playwright 56/56) |
| `feat/pricing` (issue de `design/carbon-amber`) | BIZ-03 : prix HT par dépôt, prix figé à la vente, règlement au réassort, KPI en euros, migration 0025, `docs/beta-next/PRICING-SPEC.md` | validée en local : `verify:local` 14/14, prix 50/50, Playwright 61/61 |

Rien n'est appliqué sur Supabase distant ni déployé ; `master` intact.

Prochaines étapes possibles : relire et fusionner `feat/pricing` → `design/carbon-amber` → `release/1.4.0-beta.1` ; appliquer 0021–0025 sur un staging ; décider BIZ-02.

Pour reprendre en local : Docker Desktop lancé, `npx supabase start`, `npx supabase db reset`, `npm run seed:demo`, `npm run dev` (Node 24). Comptes démo : `fournisseur@demo.local`, `cedre@demo.local`, `marais@demo.local`, `lumiere@demo.local` / `demo-local-2026`.
