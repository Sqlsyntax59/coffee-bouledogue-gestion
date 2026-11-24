# TEST REPORT — beta-next

Date : 2026-11-24 · Poste : Windows 11 · npm 12.1.0.
Node : le Node installé sur le poste est **v27.0.0-alpha** (non LTS). Les tests de ce rapport ont été exécutés avec **Node 24.22.3** (archive officielle, checksum SHA-256 vérifié, extraite dans un dossier temporaire, installation système non modifiée), sauf mention contraire.

**Aucun test n'a été exécuté contre Supabase de production ni contre un staging.** Tous les tests base de données ont tourné sur une base **locale jetable** (Supabase CLI + Docker Desktop, installés avec l'accord du propriétaire, option B).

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

## Non exécuté

| Élément | Raison |
|---------|--------|
| Cron `GET /api/cron/monthly-reminder` avec `Authorization: Bearer` (OPS-01) | non lancé ; correctif vérifié uniquement par `tsc` |
| Redirection `/login` pour un compte sans profil (AUTH-01) | non testé en navigateur ; correctif vérifié uniquement par `tsc` |
| Service Worker v2 (SEC-08) | non testé en navigateur (hors ligne après déconnexion) |
| Migration `0021` sur le Supabase réel | **non appliquée** |
| Lint | aucun script `lint` dans le projet |
| Tests unitaires | aucun n'existe |
| Responsive / Lighthouse sur navigateur | non lancés (analyse statique seulement, voir AUDIT) |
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
