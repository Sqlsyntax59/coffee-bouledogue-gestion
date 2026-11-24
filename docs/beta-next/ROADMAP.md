# ROADMAP — vers la bêta modernisée

Les identifiants renvoient à `AUDIT.md`. Ordre = ordre de merge conseillé.

## Phase 0 — Socle technique (branches prêtes, non mergées)

Ordre de merge : la PR #1 d'abord, puis les branches suivantes (elles sont empilées).

1. **PR #1** `chore/audit-fix` — `npm audit fix` (34 → 7).
2. `chore/next-16` — Next 16.4.6 (→ 5 modérées).
3. `chore/proxy-migration` — `middleware.ts` → `proxy.ts`.
4. `chore/ci-node` — Node 24, `engines`, `.nvmrc`, script et étape CI `typecheck`.
5. `fix/cron-vercel-auth` — OPS-01 (indépendante, part de `chore/ci-node`).
6. `fix/proxy-no-redirect-loop` — AUTH-01 (part de `chore/proxy-migration`).
7. `fix/rpc-create-consignment-guard` — SEC-01 : fichier de migration seulement.
8. `fix/service-worker-static-cache` — SEC-08 (part de `chore/ci-node`).
9. `fix/a11y-allow-zoom` — UX-01 (part de `chore/ci-node`).
10. `fix/sales-report-success-message` — UX-05 (part de `chore/ci-node`).
11. `chore/supabase-local-config` — config `supabase init` (part de `chore/ci-node`).
12. `test/rls-after-0019` — mise à jour des tests RLS (part de `fix/rpc-create-consignment-guard`, donc après la branche 7).
13. `fix/a11y-modal` — UX-02 (part de `chore/ci-node`).
14. `fix/cancel-consignment-stock-guard` — BIZ-01, migration `0022` (part de `fix/rpc-create-consignment-guard`, donc après la branche 7).
15. `refactor/require-admin` — ARCH-01 / QUAL-01 (part de `chore/ci-node`).
16. `docs/beta-next` — ces rapports.
(`test/local-integration` regroupe tout, à des fins de test local ; ne pas merger.)

## Phase 1 — Bloquants bêta (P0/P1)

| Tâche | Réf. | Dépend de | Besoin du propriétaire |
|-------|------|-----------|------------------------|
| Appliquer `0021` sur le **staging**, tester, puis planifier la production | SEC-01 | accès Supabase staging | **oui** (migration) |
| Vérifier côté Vercel que le cron s'exécute (logs) | OPS-01 | déploiement de la branche | oui |
| Changer les mots de passe des comptes de test ; passer les e2e/scripts en variables d'env | SEC-02 | — | **oui** (comptes) |
| Appliquer `0022` (garde de stock négatif à l'annulation) après `0021`, sur staging puis production | BIZ-01 | `0021` | **oui** (migration) |
| Trancher la règle des ajustements positifs | BIZ-02 | — | **oui** (décision métier) |
| Rejouer E2E + RLS + concurrence sur le **staging** (déjà verts en local) | TEST-01 | clés staging | oui |
| Seed autonome (comptes, livraison postée, données attendues par les E2E) | TEST-02 | — | non |
| Tester le Service Worker v2 dans un navigateur (hors ligne après déconnexion) | SEC-08 | merge de la branche | non |

## Phase 2 — Durcissement (P2)

- ~~Helper `requireAdmin` + validation des entrées (ARCH-01, QUAL-01)~~ : fait (`refactor/require-admin`).
- RPC transactionnelle `delete_retailer` (ARCH-02).
- Retirer INSERT/DELETE directs sur `stock_movements`, interdire UPDATE (SEC-04).
- Rate limiting adapté au serverless (SEC-03).
- Relance des rappels cron en échec (OPS-02).
- Ajouter script `lint` et une étape CI de tests sur Supabase local (`supabase start`) pour sortir de la dépendance au staging.
- Étudier une CSP (Sentry, Supabase, images).

## Phase 3 — Optimisations (P3) et finitions

- Échapper le HTML de l'e-mail (SEC-07), `redirectTo` fixe (SEC-06).
- Créer la RPC `get_missing_report_retailers` ou supprimer le repli N+1 (PERF-01).
- Trancher le sort de `beta/v1.3.0-beta` (CFG-01).
- Audit UX/UI et responsive, accessibilité (non couverts ici).
- Réévaluer les 5 vulnérabilités Sentry à chaque mise à jour.

## Hors périmètre de cette feuille de route

Aucune fonctionnalité métier nouvelle. Aucune intégration d'IA dans l'application.
