# TEST REPORT — beta-next

Date : 2026-11-24 · Poste : Windows 11 · npm 12.1.0.
Node : le Node installé sur le poste est **v27.0.0-alpha** (non LTS). Les tests de ce rapport ont été exécutés avec **Node 24.22.3** (archive officielle, checksum SHA-256 vérifié, extraite dans un dossier temporaire, installation système non modifiée), sauf mention contraire.

**Aucun test n'a été exécuté contre Supabase de production ni contre un staging.** Tous les tests base de données ont tourné sur une base **locale jetable** (Supabase CLI + Docker Desktop, installés avec l'accord du propriétaire, option B).

## Validation de la branche intégrée `release/1.4.0-beta.1` (Phase 2)

Les résultats des sections suivantes ont été obtenus sur des **branches séparées** pendant la phase 1. La validation qui fait foi est celle de la **branche intégrée**, par `npm run verify:local` (Node 24.22.3, base locale vierge, serveur de production `next start`), exécutée en entier avec succès une fois (la suite Playwright, 48/48, a passé une seconde fois pendant la vérification par mutation) :

| Étape | Résultat |
|-------|----------|
| `npm ci` (depuis le lockfile) | OK, 273 paquets |
| typecheck / build de production | OK |
| 24 migrations sur base vierge | OK |
| `seed:local` | OK |
| Tests de migrations (`scripts/migration-tests.ts`) | 8/8 |
| Tests RLS (`scripts/rls-tests.ts`) | 14/14 |
| Tests de concurrence | 6/6 |
| Tests RPC / ledger (`scripts/ledger-tests.ts`) | 20/20 |
| Playwright : E2E métier, API admin, cron, sécurité navigateur, responsive | 48/48 |
| `npm audit --audit-level=high` | OK (5 modérées) |

**Vérification par mutation** (la version d'avant chaque correctif est remise en place ; la suite concernée doit échouer) : 12/12 détectés.

| Correctif | Suite qui échoue sans lui |
|-----------|---------------------------|
| SEC-01 (migration 0021) | ledger-tests, rls-tests |
| BIZ-01 (0022) | ledger-tests |
| ARCH-02 (0023) | ledger-tests |
| durcissement (0024) | migration-tests |
| OPS-01 (cron Bearer) | cron.spec (2 tests) |
| OPS-02 (cron retry) | cron.spec (1 test) |
| AUTH-01 (proxy sans profil) | security.browser.spec |
| SEC-08 (Service Worker) | security.browser.spec |
| UX-02 (Modal) | security.browser.spec |
| UX-01 (zoom) | retailer.responsive.spec |
| UX-05 (message ventes) | retailer.sales-report |
| ARCH-01 / QUAL-01 (routes admin) | api.admin.spec (4 tests) |

Limites : Windows uniquement, données de seed, une seule base locale ; jamais staging ni production ; la CI GitHub n'exécute pas encore ces suites. Les anomalies ci-dessous ont été reproduites ou confirmées lors des phases précédentes ; AUTH-01, qui n'avait été que déduite du code, est désormais confirmée (le test échoue avec l'ancien proxy).

## Environnement de test local

- Docker Desktop 4.100.1 ; Supabase CLI (via `npx supabase`) ; `supabase init` (config versionnée dans `chore/supabase-local-config`) ; `supabase start`.
- Les **21 migrations** (0001–0021) s'appliquent sans erreur sur une base vierge (`supabase start` puis `supabase db reset`).
- `.env.local` pointe vers `http://127.0.0.1:54321` avec les clés de démonstration de Supabase local (ignoré par git).
- Données : `scripts/seed.ts`, `scripts/seed-beta.ts`, plus, créés à la main en local, le compte `supplier@test.local` attendu par les scripts RLS/concurrence, le compte détaillant attendu par les E2E (rattaché à « Beta Retailer 1 ») et un détaillant « chez gerald » attendu par un E2E. La livraison de seed `DRAFT` a été postée via la RPC `post_consignment`.

## Résultats

| Suite | Résultat | Détail |
|-------|----------|--------|
| `tsc --noEmit` | **OK** (code retour 0) | branches `chore/proxy-migration`, `chore/ci-node`, `fix/*`, avec Node 24 sur `fix/sales-report-success-message` |
| `npm run build` (Next 16.4.6) | **OK** | 22 routes ; avertissement de dépréciation du middleware disparu après `proxy.ts` |
| Playwright E2E (`npm run test:e2e`, 16 tests) | **16/16 OK** après correctifs | première exécution : 14 OK, 2 KO (voir ci-dessous) ; code testé : `chore/ci-node` + `fix/sales-report-success-message` |
| Tests RLS (`scripts/rls-tests.ts`) | **14/14 OK** après mise à jour du script | exécution initiale en échec (script périmé, voir TEST-02) ; testé avec la migration `0021` appliquée |
| Tests de concurrence (`scripts/concurrency-tests.ts`) | **6/6 OK** | double `post_consignment`, ventes concurrentes dépassant le stock, post+cancel concurrents |
| Vérification SEC-01 (avant/après `0021`) | **Confirmée** | voir ci-dessous |

### Vérification de SEC-01 sur base locale

Appel RPC `create_consignment` avec des paramètres valides :

| Appelant | Avant `0021` (migrations ≤ 0020) | Après `0021` |
|----------|----------------------------------|--------------|
| anon (non connecté) | **AUTORISÉ** — livraison créée | refusé (`permission denied`) |
| détaillant | **AUTORISÉ** — livraison créée | refusé (`Access denied: only supplier…`) |
| admin | autorisé | autorisé |

Le constat P0 est donc **reproduit**, et le correctif `0021` le résout sur base locale. L'application en production n'a pas été touchée.

### E2E : les 2 échecs de la première exécution

1. `supplier.dashboard › dashboard loads with retailers` : le test attend un détaillant nommé « chez gerald », donnée propre à la base réelle. Échec dû aux données de test, pas à l'application ; réussi après création de ce détaillant en local. **Couplage du test aux données de production** (TEST-02).
2. `retailer.sales-report › submit sales report with future dates` : **défaut réel de l'application** (UX-05). Après l'enregistrement, `checkExistingReport()` remplaçait aussitôt le message de succès par « Rapport existant trouvé », et le minuteur de 3 s pouvait effacer un message ultérieur (« Rapport supprimé »). Le rapport était bien créé, mais la confirmation n'apparaissait jamais. Corrigé dans `fix/sales-report-success-message` ; le test passe.

### RLS : script périmé

`scripts/rls-tests.ts` interrogeait `stock_declarations` et la RPC `statement_lines`, supprimées/obsolètes depuis la migration `0019`, et supposait un compte `supplier@test.local` que le seed ne crée pas (le seed crée un autre e-mail). Le script a été mis à jour (branche `test/rls-after-0019`) et complété par 3 assertions sur `create_consignment` (anon refusé, détaillant refusé, supplier autorisé).

Précondition à connaître : les suites RLS et concurrence supposent une livraison **postée** pour le détaillant A ; le seed laisse la livraison en `DRAFT`.

## Vérifications en navigateur et par requêtes (base locale, branche `test/local-integration` = tous les correctifs fusionnés, Node 24, Chromium via Playwright)

| Point | Résultat |
|-------|----------|
| OPS-01 cron `GET /api/cron/monthly-reminder` | sans en-tête → 401 ; `Authorization: Bearer` erroné → 401 ; **`Authorization: Bearer <CRON_SECRET>` → 200** ; **`x-cron-secret` → 200**. La réponse était `skipped` (jour du mois ≠ `REMINDER_DAY_OF_MONTH`) : l'authentification est validée, l'envoi de rappels n'a pas été exécuté. |
| AUTH-01 compte connecté **sans profil**, accès à `/retailer/stock` | atterrit sur `/login`, formulaire visible, 2 navigations, **pas de boucle**. Le comportement *avant* correctif n'a pas été rejoué : la boucle reste déduite de la lecture du code. |
| SEC-08 Service Worker v2 après navigation sur 3 pages détaillant | SW enregistré, cache `bouledogue-v2` : 33 entrées, **0 page authentifiée** (`/retailer`, `/supplier`, `/login`, `/`). Le test « hors ligne après déconnexion » n'a pas été rejoué. |
| Débordement horizontal à 375 px (10 pages : 4 détaillant, 6 fournisseur) | **aucun débordement** (`scrollWidth = clientWidth = 375`), captures relues pour `retailer/adjustments` et `supplier/export` : mise en page correcte. Limite : jeu de données de seed ; l'historique des ajustements était vide, donc le tableau de cette page n'a pas été rendu avec des lignes. |

## Non exécuté

| Élément | Raison |
|---------|--------|
| Envoi réel des rappels e-mail du cron (Resend) | clé Resend absente en local ; jour du mois ≠ jour configuré |
| Migration `0021` sur le Supabase de staging/production | **non appliquée** (aucun accès, validation du propriétaire requise) |
| Tests E2E/RLS/concurrence sur staging ou production | aucun accès ; jamais lancés hors base locale |
| Lint | aucun script `lint` dans le projet |
| Tests unitaires | aucun n'existe |
| Lighthouse, tests sur appareils réels, lecteur d'écran | non lancés |
| Configuration réelle Vercel et Supabase, RLS réellement actives en production | pas d'accès ; à comparer avec les migrations |

## Limites de la couverture

- Les E2E ne couvrent pas : annulation de livraison avec stock insuffisant (BIZ-01), suppression de détaillant en échec partiel (ARCH-02), rappels cron en échec (OPS-02).
- Les suites ont tourné sur un jeu de données de seed, pas sur les données réelles.
- **Node 27 alpha est incompatible** avec `next dev` : le serveur répond 500 (`headers.hasOwnProperty is not a function`) sur toutes les pages. Aucune de ces erreurs ne se produit avec Node 24. Ne pas utiliser Node 27 alpha pour développer ou tester.

## Pour rejouer

```
# Node 24 requis (.nvmrc)
npx supabase start                      # Docker Desktop lancé
# .env.local : URL/clés affichées par supabase start (voir .env.example)
npx ts-node scripts/seed.ts && npx ts-node scripts/seed-beta.ts
# comptes/données attendus par les tests : voir « Environnement de test local »
npx playwright install chromium
npm run test:e2e && npm run test:rls && npm run test:concurrency
```

## Validation bêta locale (2026-11-24, branche `release/1.4.0-beta.1` @ 9df12c3)

`npm run verify:local` : 13/13 étapes OK (typecheck, build, 24 migrations, seed, migrations 8/8, RLS 14/14, concurrence 6/6, RPC 20/20, Playwright 48/48, audit 0 haute/critique). Base 100 % locale (127.0.0.1), aucun accès distant, aucun e-mail, aucun déploiement.
Données de démonstration : `npm run seed:demo` (1 fournisseur, 3 détaillants, 20 produits, livraisons brouillon/validée/annulée, ventes hebdomadaires, ajustements, rappel). Comptes locaux : `fournisseur@demo.local`, `cedre@demo.local`, `marais@demo.local`, `lumiere@demo.local`, mot de passe `demo-local-2026`.
Non applicable en local (non déclaré réussi) : cron Vercel réel, variables Vercel, Node côté Vercel, RLS/Supabase distants, envoi Resend.
