# CHANGELOG — beta-next

Modifications préparées en branches, **non mergées**. Format : branche · commit · effet.

## Dépendances
- `chore/audit-fix` · `8af6f98` · `npm audit fix` : 34 → 7 vulnérabilités (`package-lock.json` seul). PR #1.
- `chore/next-16` · `8831b11` · `next` 15 → **16.4.6** ; Next met à jour `tsconfig.json` (`jsx: react-jsx`, `.next/dev/types`) et `next-env.d.ts`. 7 → 5 vulnérabilités.

## Migration Next 16
- `chore/proxy-migration` · `ee88e30` · `src/middleware.ts` → `src/proxy.ts`, fonction `middleware` → `proxy`. Logique inchangée. L'avertissement de dépréciation disparaît au build.

## Outillage
- `chore/ci-node` · `f2f8f35` · CI en Node 24 ; ajout de `npm run typecheck` (et étape CI) ; `.nvmrc` = 24 ; `engines.node >= 22` ; `*.tsbuildinfo` ignoré.

## Correctifs
- `fix/cron-vercel-auth` · `77e5b57` · le cron accepte `Authorization: Bearer <CRON_SECRET>` (Vercel Cron) en plus de `x-cron-secret`. (OPS-01)
- `fix/proxy-no-redirect-loop` · `a983fa7` · plus de boucle de redirection pour un utilisateur connecté sans profil. (AUTH-01)
- `fix/rpc-create-consignment-guard` · `349f3be` · migration `0021_secure_create_consignment.sql` : garde `is_supplier()`, validation, `REVOKE` PUBLIC/anon. **Non appliquée, SQL non exécuté.** (SEC-01)

- `fix/service-worker-static-cache` · le Service Worker (v2) ne met plus en cache que les ressources statiques ; les pages authentifiées ne sont plus stockées. Non testé dans un navigateur. (SEC-08)
- `fix/a11y-allow-zoom` · retrait de `maximumScale: 1` dans le viewport. (UX-01)
- `fix/sales-report-success-message` · le message de succès (et de suppression) n'est plus écrasé par `checkExistingReport()` ; le minuteur de 3 s n'efface que son propre message. Validé par l'E2E `retailer.sales-report`. (UX-05)

- `fix/a11y-modal` · `Modal` accessible : `role="dialog"`, `aria-modal`, `aria-labelledby`, piège et restitution du focus, bouton de fermeture nommé, `overflow` du body restauré. Vérifié en navigateur sur la modale « Nouveau retailer ». (UX-02)
- `fix/cancel-consignment-stock-guard` · migration `0022_cancel_consignment_stock_guard.sql` : `cancel_consignment` prend le verrou par détaillant et refuse si l'annulation rendrait un stock négatif. Sur base locale : avant, stock 6 → −4 ; après, annulation refusée, et annulation autorisée quand rien n'a été vendu. **Non appliquée en staging/production.** (BIZ-01)

- `refactor/require-admin` · `src/lib/adminApi.ts` (`requireAdmin`, `adminClient`, `isUuid`, `isEmail`) remplace le bloc d'authentification dupliqué dans les 4 routes `/api/admin/*` ; validation des entrées (UUID, e-mail, types, longueurs) ; l'erreur d'invitation n'expose plus le message du fournisseur. Logique métier et formes de réponse conservées. 12 requêtes HTTP vérifiées sur base locale (401/403/400/200, refus de suppression avec livraison). Le limiteur de débit (5 req/min) reste en mémoire (SEC-03). (ARCH-01, QUAL-01)
- `fix/cron-retry-failed` · une ligne `reminder_logs` en `FAILED` est retentée au passage suivant (nouveau compteur `retried`) au lieu d'être ignorée. Vérifié en local avec une clé Resend invalide (1er passage `failed:1`, 2ᵉ passage `retried:1`) ; l'envoi réussi n'a pas pu être testé. (OPS-02)
- `fix/delete-retailer-atomic` · migration `0023_delete_retailer_atomic.sql` (RPC `delete_retailer_if_empty`, réservée au `service_role`) : vérifications, suppression du profil et du détaillant dans une transaction avec verrou ; l'utilisateur Auth est supprimé en dernier. La route utilise la RPC. Vérifié en local (400 avec livraison, 200 sans données avec profil et compte Auth supprimés, 404 inconnu, RPC refusée à anon/authenticated). **Non appliquée en staging/production.** (ARCH-02)

## Tests et outillage local
- `test/autonomous-e2e-seed` · `e2e/credentials.ts` (variables `E2E_*`) remplace les identifiants et le nom de détaillant réels dans les E2E ; `scripts/seed-e2e.ts` (`npm run seed:e2e`) crée comptes, détaillant, produits et une livraison postée, et **refuse toute base non locale**. 16/16 depuis une base vierge avec tous les correctifs fusionnés. (TEST-02, SEC-02 partiel)
- `test/rls-after-0019` · `scripts/rls-tests.ts` mis à jour (tables/RPC obsolètes remplacées par leurs équivalents ledger) + 3 assertions sur `create_consignment`. 14/14 sur base locale.
- `chore/supabase-local-config` · `supabase/config.jsonc` et `supabase/.gitignore` issus de `supabase init`, pour `supabase start` en local.

## Documentation
- `docs/beta-next` · ce dossier.

## Non modifié
Fonctionnalités métier, schéma existant, données, `master`.
