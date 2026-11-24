# Changelog — Depot Supervision MVP

Toutes les modifications notables du projet sont documentées dans ce fichier.

Le format est basé sur [Keep a Changelog](https://keepachangelog.com/fr/1.0.0/).

---

## [1.4.0-beta.1] - 2026-11-24 (non publiée)

Version de consolidation : modernisation, correctifs de sécurité et d'intégrité, environnement de test reproductible. Détail, preuves et priorités : `docs/beta-next/` (AUDIT, TEST-REPORT, SECURITY-REPORT, GO-NO-GO). Ordre d'application des migrations : `docs/beta-next/APPLY-MIGRATIONS.md`.

> `beta/v1.3.0-beta` (tag du 2026-11-24) ne contenait que des mises à jour de dépendances dans les plages existantes ; elles sont reprises ici par-dessus Next 16. Cette version porte donc le numéro suivant (1.4.0-beta.1) et le tag `v1.3.0-beta` n'est ni déplacé ni supprimé.

### Security
- **SEC-01 (P0)** — migration 0021 : `create_consignment` était exécutable sans autorisation (appel anonyme compris) ; garde `is_supplier()`, validation des quantités, `REVOKE` PUBLIC/anon sur les RPC.
- Migration 0024 : `statement_lines` et `ledger_statement_lines` ne sont plus exécutables par anon ; privilèges par défaut durcis.
- **SEC-08** — le Service Worker ne met plus en cache que les ressources statiques (les pages connectées restaient lisibles hors ligne après déconnexion).
- **SEC-02** — identifiants de test retirés des E2E, scripts et docs d'archive ; les scripts de seed refusent toute base non locale. *Action propriétaire : changer les mots de passe des comptes réels.*
- `supabase/.temp` (référence du projet de production) n'est plus suivi par git.
- Erreurs d'invitation et validation des entrées des routes `/api/admin/*` ; garde d'authentification admin unique (`src/lib/adminApi.ts`).

### Fixed
- **OPS-01 (P0)** — le cron acceptait uniquement `x-cron-secret` alors que Vercel Cron envoie `Authorization: Bearer` : les rappels mensuels étaient probablement rejetés (401).
- **OPS-02** — un rappel e-mail en échec est retenté à l'exécution suivante.
- **BIZ-01** — migration 0022 : l'annulation d'une livraison dont le stock a été vendu rendait le stock négatif ; elle est désormais refusée.
- **ARCH-02** — migration 0023 : suppression d'un détaillant atomique (une seule transaction), compte Auth supprimé en dernier.
- **AUTH-01** — plus de boucle de redirection pour un utilisateur connecté sans profil.
- **UX-05** — le message de confirmation de la page ventes n'était jamais visible après l'enregistrement.
- **UX-01 / UX-02** — zoom mobile autorisé ; `Modal` accessible (rôle `dialog`, focus piégé et restitué, bouton de fermeture nommé).

### Changed
- Next.js 15 → **16.4.6** ; `middleware.ts` → `proxy.ts` ; React 19.3, `@supabase/supabase-js` 2.119, Sentry 10.78 et dépendances mises à jour dans leurs plages (npm audit : 34 → 5 vulnérabilités modérées, toutes dans la chaîne de build du plugin Sentry).
- Node **24 LTS** (`.nvmrc`, CI) ; `engines`: `>=22 <27` avec `engine-strict` (Node 27 alpha fait planter `next dev`).
- CI : étape `typecheck` ajoutée.

### Added
- `npm run seed:local` (jeu de données local complet), `npm run verify:local` (validation complète sur base Supabase locale vierge).
- Suites de tests : migrations (`scripts/migration-tests.ts`), RPC/ledger (`scripts/ledger-tests.ts`), API admin, cron, sécurité navigateur et responsive (Playwright) ; tests RLS mis à jour.
- Spécification BIZ-02 (ajustements avec validation fournisseur) et tests associés, **non implémentés** : `docs/beta-next/BIZ-02-SPEC.md`.

---

## [1.2.0] - 2026-02-24

### Added
- **Miniatures produits** : upload, compression et affichage sur toutes les pages
  - `src/lib/imageUtils.ts` : compression client-side Canvas API (512px max, JPEG 80%)
  - Supabase Storage bucket `product-images` (public read, supplier write)
  - **Migration 0017** : ajout colonne `thumbnail_path TEXT` sur `products`
  - **Migration 0018** : policies RLS storage (INSERT/UPDATE/DELETE supplier, SELECT public)
  - Supplier : upload sur `/supplier/products`, affichage sur stocks et consignments
  - Retailer : miniatures sur stock, sales-report, adjustments (dropdown custom), ledger, declaration
- **Export détaillé (traçabilité)** : 1 ligne = 1 mouvement avec date, heure, SKU, produit, type (FR), quantité, note
  - Query directe `stock_movements` avec join `products`
  - Types traduits en français : Livraison, Vente, Ajustement, Annulation livraison
- **Export PDF** : génération A4 paysage via `window.print()` (zéro dépendance)
  - En-tête branding violet Depot Supervision + nom retailer + période en français
  - Tableau avec lignes alternées, badges colorés par type, quantités vert/rouge
  - Ligne de totaux en mode détail
  - Pied de page "Document généré automatiquement"
- **Sélecteur format** : toggle PDF / CSV sur page export
- **Sélecteur type** : toggle Détail (traçabilité) / Synthèse (résumé) sur page export
- **BOM UTF-8** ajouté aux exports CSV pour compatibilité Excel FR
- **Nom fichier** enrichi : inclut nom du retailer et période

### Fixed
- **CI build** : ajout placeholder `SUPABASE_SERVICE_ROLE_KEY` dans `.github/workflows/ci.yml`
- **Unicode escapes** : remplacement `\u00e9` par `é` dans `supplier/products/page.tsx`

### Changed
- Page export renommée de "Export CSV (Ledger)" à "Export"
- Headers CSV synthèse traduits en français (sku, produit, livraisons, ventes, ajustements, delta_net, stock_fin)

---

## [1.1.0] - 2026-02-19

### Added
- **Migration 0016** : Table `reminder_logs` (idempotence UNIQUE, RLS supplier-only SELECT, system-owned)
- **Cron route** `/api/cron/monthly-reminder` : relance email mensuelle pour rapports manquants
  - Auth via `x-cron-secret` header
  - Gate jour du mois configurable (`REMINDER_DAY_OF_MONTH`)
  - Calcul automatique période M-1 (gère janvier → décembre)
  - Idempotence via UNIQUE constraint (`retailer_id, period, reminder_type`)
  - Mode DRY_RUN si `RESEND_API_KEY` absent
  - Log structuré JSON du résumé d'exécution
- **Vercel Cron** : `vercel.json` schedule daily 06:00 UTC
- **Script local** : `npm run cron:monthly-reminder` pour test local
- **Intégration Resend** : email en français avec CTA "Faire ma déclaration"
- **Sentry Next.js** : `@sentry/nextjs` installé + configs client/server/edge (prêt, non activé sans DSN)
- **GitHub Actions CI** : workflow `ci.yml` (install, build, lint) — prêt à activer

### Security
- Route cron protégée par `CRON_SECRET` (401 si invalide/absent)
- Aucune donnée sensible (email, nom) dans les réponses HTTP — uniquement des compteurs
- Erreurs traitées retailer par retailer (un échec n'arrête pas le batch)

---

## [1.0.2] - 2026-02-19

### Security
- **Migration 0013** : Atomicité RPCs — `SELECT ... FOR UPDATE` sur consignments, `pg_advisory_xact_lock` sur opérations stock
- **Migration 0014** : Immutabilité ledger — DELETE supplier-only sur `stock_movements`, `sales_reports`, `sales_report_items`
- **Migration 0015** : Nettoyage policies orphelines (résidu 0011 partiel) — DROP + recréation consolidée
- **Middleware SSR** : `@supabase/ssr` createServerClient avec cookie sync et redirections auth
- **Rate limiting** : 5 req/min/IP sur `/api/admin/*` (create-retailer, update-retailer, delete-product)

### Added
- RPC `delete_my_sales_report(UUID)` : suppression atomique rapport retailer (mouvements + items + rapport)
- RPC `delete_sales_report(UUID)` : suppression atomique rapport par supplier
- `src/middleware.ts` : middleware Next.js SSR auth (redirect login/supplier/retailer)
- `src/lib/rateLimiter.ts` : rate limiter in-memory (Map, cleanup 5 min)
- `scripts/concurrency-tests.ts` : 3 tests concurrence (double-post, sales excédant stock, post+cancel)
- Script `test:concurrency` dans package.json

### Changed
- **Sales report suppression** : 3 appels DELETE séquentiels → 1 appel RPC atomique `delete_my_sales_report`
- **Tests RLS** : étendu de 7 à 11 assertions (immutabilité ledger, INSERT/DELETE guards)

### Fixed
- Policies orphelines 0009/0011 laissant retailer DELETE `sales_reports` (OR-combine permissive)
- Tests RLS DELETE : pattern re-SELECT (PostgreSQL RLS bloque DELETE silencieusement)

---

## [1.0.1] - 2026-01-20

### Added
- **Système d'authentification complet 3-modes**
  - Mode "login" classique (email + mot de passe)
  - Mode "forgot" : réinitialisation mot de passe par email
  - Mode "recovery" : définir nouveau mot de passe après reset
  - Détection automatique token recovery depuis URL hash Supabase
  - Fonction `requestPasswordReset()` dans `src/lib/auth.ts`
  - Fonction `updatePassword()` dans `src/lib/auth.ts`

- **UX améliorée page login**
  - Remember me checkbox (UI-only, préparation future)
  - Messages d'erreur explicites ("Email ou mot de passe incorrect")
  - Loading states sur tous les boutons
  - Délai 100ms post-login pour persistence session Supabase
  - Suspense boundary pour Next.js 15 (useSearchParams)

- **Redirection intelligente**
  - Retailers redirigés vers `/retailer/stock` au lieu de `/retailer`
  - Landing direct sur la page Stock après login

- **Script utilitaire**
  - `scripts/update-supplier-email.ts` : Mise à jour email supplier via Admin API

### Changed
- **Configuration emails Supabase**
  - Secure password change activé
  - Redirect URL configurée : `{window.location.origin}/login?type=recovery`
  - Templates emails fonctionnels

- **Page login (`src/app/login/page.tsx`)**
  - Refonte complète avec state machine 3 modes (login/forgot/recovery)
  - Wrapper Suspense pour composant LoginForm

- **Migration 0011 : Optimisation RLS (performance warnings)**
  - Élimination warnings `auth_rls_initplan` : auth.uid() wrappé en subquery
  - Élimination warnings `multiple_permissive_policies` : fusion policies avec OR logic
  - Passage de 33 policies avec warnings à 40+ policies optimisées (0 warnings)
  - Séparation INSERT/UPDATE/DELETE en policies distinctes (syntaxe PostgreSQL)

- **Migration 0012 : Correction security_definer_view**
  - `vw_current_stock` recréée avec `security_invoker = true`
  - Enforce RLS depuis `stock_movements` au lieu de bypass

- **Seed data**
  - Email supplier mis à jour : `supplier@test.local` → `maleocokesix@gmail.com`

### Fixed
- Next.js 15 useSearchParams() : Ajout Suspense boundary obligatoire
- Session persistence : Délai 100ms après login pour éviter redirect immédiat
- Recovery mode detection : Hash params Supabase correctement parsés
- Console logs debug nettoyés après validation recovery flow
- **Password recovery redirect** : Ajout paramètre `?type=recovery` au redirectTo
- **RLS performance** : 0 warnings Supabase advisor (auth_rls_initplan, multiple_permissive_policies)
- **Security definer view** : 0 errors Supabase advisor (vw_current_stock)

### Security
- **Migration 0011** : Optimisation requêtes RLS via STABLE subqueries
- **Migration 0012** : Enforce RLS sur view au lieu de bypass avec SECURITY DEFINER

---

## [1.0.0] - 2026-01-18

### Added
- **Gestion complète des retailers** (admin)
  - Page `/supplier/retailers` avec liste, création, édition
  - Création de retailer avec option d'accès login (email + mot de passe)
  - Affichage unique des credentials après création (copy to clipboard)
  - Toggle active/inactive via badge cliquable
  - API routes admin : `POST /api/admin/create-retailer`, `PATCH /api/admin/update-retailer`
  - Authentification Bearer token pour sécuriser les API admin

- **Suppression de produits avec protection des données**
  - Bouton "Supprimer" sur page `/supplier/products`
  - API route : `DELETE /api/admin/delete-product`
  - Vérifications avant suppression :
    - Bloque si produit utilisé dans consignments (historique)
    - Bloque si produit utilisé dans sales_reports
    - Bloque si produit a du stock restant (stock_movements)
  - Messages d'erreur explicites pour chaque cas

- **Branding et UI**
  - Logo watermark global (boule.png) sur toutes les pages (opacity 0.06)
  - Logo agrandi x4 sur page login (320x320px)
  - Component `Modal.tsx` réutilisable avec backdrop et gestion ESC/click-outside

- **Sécurité et RLS**
  - Migration 0009 : RLS DELETE policies pour `sales_reports`, `sales_report_items`, `stock_movements`
    - Permet aux retailers de supprimer leurs propres rapports
    - Cascade delete vers items et mouvements de stock
  - Migration 0010 : Fix Supabase security warnings
    - Ajout `SET search_path = public` aux fonctions SECURITY DEFINER
    - Fonctions concernées : `is_supplier()`, `my_retailer_id()`, `ledger_statement_lines()`

- **Navigation**
  - Lien "Retailers" ajouté dans toutes les pages supplier

### Changed
- **Documentation**
  - RLS.md mis à jour pour refléter le système ledger (v2.0)
  - Ajout de STATUS.md avec état complet du projet
  - Ajout de CHANGELOG.md (ce fichier)
  - Ajout de NEXT_STEP.md avec actions prioritaires
  - Ajout de PRP.md (Product Release Plan)

### Fixed
- API admin authentication : passage de cookies à Authorization Bearer token
- Nom de colonnes dans API delete-product : `qty_delta` au lieu de `quantity`
- Table ledger : `stock_movements` au lieu de `stock_ledger` (qui n'existe pas)

---

## [0.9.0] - 2026-01-17

### Added
- **Sales Report avec détection et suppression**
  - Détection des rapports existants pour une période (UNIQUE constraint)
  - Bouton de suppression avec confirmation
  - Mode lecture seule si rapport existe déjà
  - Modal de confirmation avant suppression

- **Dashboard Supplier amélioré**
  - Affichage stock temps réel par retailer
  - Liens rapides vers détail stock de chaque retailer
  - Période des déclarations affichée clairement

- **Workflow Consignments**
  - Boutons "Poster" et "Annuler" pour les consignments
  - Liste avec statuts visuels (DRAFT/POSTED/CANCELLED)
  - Appel RPC `post_consignment()` et `cancel_consignment()`

### Fixed
- Gestion propre de `AuthSessionMissingError` (pas d'exception si déjà déconnecté)
- Passage items sales_report en JSONB direct (pas stringifié)
- Label page déclaration : "Stock à déclarer" plus clair

---

## [0.8.0] - 2026-01-16

### Added
- **Système Ledger complet** (migration 0006, 0007, 0008)
  - Table `stock_movements` : single source of truth pour le stock
  - Movement types : CONSIGNMENT_POSTED, SALE, ADJUSTMENT, CONSIGNMENT_CANCELLED
  - Table `sales_reports` + `sales_report_items` : remplace stock_declarations
  - View `vw_current_stock` : agrégation temps réel du stock
  - Workflow consignments : DRAFT → POSTED → CANCELLED

- **RPC Functions sécurisées** (SECURITY DEFINER)
  - `post_consignment(consignment_id)` : valide et crée mouvements stock
  - `cancel_consignment(consignment_id, reason)` : annule avec reversal
  - `create_sales_report(...)` : crée rapport + items + mouvements atomiquement
  - `create_adjustment(...)` : ajustements manuels stock
  - `ledger_statement_lines(retailer_id, period)` : export CSV par période

- **RLS pour Ledger**
  - Policies SELECT pour stock_movements (supplier : all, retailer : own)
  - Policies pour sales_reports et sales_report_items
  - INSERT via RPC uniquement (immutabilité ledger)

- **Anti-Negative Stock**
  - Validation dans `create_sales_report()` : refuse si stock insuffisant
  - Validation dans `create_adjustment()` : refuse si résultat négatif

- **Tests RLS complets**
  - Script `scripts/rls-tests.ts` : 11 tests automatisés
  - Tests isolation retailer, RPC authorization, ledger integrity
  - Tests anti-negative stock

### Changed
- `stock_declarations` devient LEGACY (conservée pour audit uniquement)
- Architecture complète autour du ledger (single source of truth)

### Fixed
- Build errors : exclude scripts from tsconfig
- Type assertions dans consignments page
- Ambiguïté RPC (migration 0008) : fix search_path

---

## [0.7.0] - 2026-01-15

### Added
- **MVP backend Supabase complet**
  - Tables : profiles, retailers, products, consignments, consignment_items, stock_declarations
  - RLS policies initiales (migrations 0001, 0002, 0003)
  - Fonctions helper : `is_supplier()`, `my_retailer_id()`

- **Frontend Next.js 15**
  - Pages supplier : dashboard, products, consignments, stocks, export
  - Pages retailer : dashboard, sales-report, stock, ledger, adjustments
  - AuthGuard component : protection routes par rôle
  - Login/logout avec Supabase Auth

### Fixed
- RLS volatile functions (migration 0004) : ajout STABLE où nécessaire
- RPC security (migration 0005) : renforcement des checks

---

## [0.6.0] - Initial Commit

### Added
- Structure projet Next.js + Supabase
- Configuration TypeScript + Tailwind
- Environment variables (.env.local)
- PRD initial (docs/PRD.md)
- Scripts seed et tests

---

## Types de changements

- **Added** : nouvelles fonctionnalités
- **Changed** : modifications de fonctionnalités existantes
- **Deprecated** : fonctionnalités bientôt supprimées
- **Removed** : fonctionnalités supprimées
- **Fixed** : corrections de bugs
- **Security** : corrections de vulnérabilités

---

**Maintenu par** : Claude Code (Release Lead)
