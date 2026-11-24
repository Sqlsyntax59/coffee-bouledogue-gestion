# AUDIT — Depot Supervision (beta-next)

Date : 2026-11-24 · Base : `master` @ `6528a0f` · Stack : Next 16.4.6, React 19, Supabase, Sentry, Playwright.

Périmètre : lecture statique du code (`src/`, `supabase/migrations/`, config, CI), **complétée par des tests exécutés sur une base Supabase locale jetable** (voir `TEST-REPORT.md`). Rien n'a été exécuté contre un Supabase de staging ou de production : l'état réel de ces environnements reste « à vérifier ».

Priorités : **P0** critique · **P1** majeur · **P2** amélioration · **P3** optimisation.
Statut : `corrigé (branche)` = correctif prêt, non mergé · `ouvert` = non traité.

## Synthèse

| ID | P | Sujet | Statut |
|----|---|-------|--------|
| SEC-01 | P0 | RPC `create_consignment` sans garde ni REVOKE | **reproduit et corrigé sur base locale** (branche `fix/rpc-create-consignment-guard`) ; **migration non appliquée en staging/production** |
| OPS-01 | P0 | Cron : en-tête d'auth incompatible avec Vercel Cron | corrigé (branche `fix/cron-vercel-auth`) ; **authentification Bearer validée en local** ; comportement réel sur Vercel à constater dans ses logs |
| SEC-02 | **P0/P1** | Identifiants de test en clair dans le dépôt ; **compte admin probablement protégé par un mot de passe trivial** | **code nettoyé** dans les branches `test/autonomous-e2e-seed` (E2E) et `chore/remove-test-credentials` (scripts, docs d'archive, garde « base locale uniquement » sur les seeds). **Non résolu : l'historique git contient toujours les valeurs, et surtout les mots de passe des comptes réels doivent être changés par toi, maintenant.** |
| AUTH-01 | P1 | Boucle de redirection pour utilisateur sans profil | corrigé (branche `fix/proxy-no-redirect-loop`) ; **absence de boucle vérifiée en navigateur** (le défaut initial n'a pas été rejoué) |
| BIZ-01 | P1 | `cancel_consignment` peut rendre le stock négatif | **reproduit et corrigé sur base locale** (migration `0022`, branche `fix/cancel-consignment-stock-guard`) ; **non appliquée en staging/production** |
| BIZ-02 | P1 | Un détaillant peut s'ajouter du stock via `create_adjustment` | ouvert (décision métier) |
| SEC-08 | P1 | Service Worker : met en cache toutes les pages GET authentifiées, y compris après déconnexion | corrigé (branche `fix/service-worker-static-cache`) ; **vérifié en navigateur : 0 page authentifiée en cache** |
| UX-01 | P2 | `maximumScale: 1` interdit le zoom (accessibilité) | corrigé (branche `fix/a11y-allow-zoom`) |
| UX-02 | P2 | `Modal` sans rôle `dialog`, sans piège de focus, bouton de fermeture sans nom accessible | **corrigé et vérifié en navigateur** (branche `fix/a11y-modal`) : rôle `dialog`, nom accessible, focus piégé puis restitué, Échap, bouton « Fermer ». Pas testé avec un lecteur d'écran. |
| UX-03 | P2 | `AuthGuard` côté client : écran « Vérification… » sans message d'erreur ; double contrôle avec le proxy | ouvert |
| UX-04 | P2 | Tableaux sans `overflow-x-auto` (`retailer/adjustments`, `supplier/export`), débordement mobile possible | **non confirmé** : aucun débordement à 375 px sur 10 pages avec les données de seed ; à revérifier avec des tableaux remplis (historique des ajustements vide lors du test) |
| CFG-02 | P3 | Configuration Vercel minimale (pas de durée max, pas de région, cron séquentiel) | ouvert |
| SEC-03 | P2 | Rate limiter en mémoire inefficace sur Vercel | ouvert |
| SEC-04 | P2 | Ledger « immuable » mais INSERT/DELETE ouverts au supplier en direct | ouvert |
| ARCH-01 | P2 | Code d'auth admin dupliqué dans 4 routes | **corrigé** (branche `refactor/require-admin`, helper `src/lib/adminApi.ts`) ; codes 401/403/429 vérifiés par requêtes HTTP sur base locale |
| ARCH-02 | P2 | `delete-retailer` non atomique | **corrigé sur base locale** (migration `0023`, branche `fix/delete-retailer-atomic`) : refus 400, succès 200, inconnu 404 vérifiés ; RPC refusée à anon et authenticated. **Migration non appliquée en staging/production.** |
| OPS-02 | P2 | Cron : un rappel en échec n'est jamais relancé | **corrigé** (branche `fix/cron-retry-failed`) : en local, 1er passage → `failed:1`, 2ᵉ passage → `retried:1` (avant : `skipped`). Une livraison e-mail réussie n'a pas été testée (clé Resend valide absente). |
| SEC-05 | P2 | 5 vulnérabilités npm modérées (chaîne Sentry/glob) | ouvert (accepté, voir SECURITY-REPORT) |
| QUAL-01 | P2 | Pas de validation d'entrée structurée sur les routes API | **corrigé pour `/api/admin/*`** (même branche) : UUID, e-mail, types et longueurs ; l'erreur d'invitation ne divulgue plus le message du fournisseur. 12 requêtes de test OK en local. Autres routes (cron, callback) non concernées. |
| UX-05 | P2 | Page ventes : le message de succès était écrasé juste après l'enregistrement | **reproduit par E2E et corrigé** (branche `fix/sales-report-success-message`) |
| TEST-01 | P2 | Pas de lint, pas de test unitaire ; CI sans tests base de données | ouvert |
| TEST-02 | P2 | Scripts/E2E périmés ou couplés aux données de production (`rls-tests` après 0019, « chez gerald », comptes attendus non créés par le seed) | **corrigé** : `rls-tests` mis à jour (`test/rls-after-0019`) ; E2E autonomes avec `npm run seed:e2e` (branche `test/autonomous-e2e-seed`, refuse les bases non locales) ; 16/16 depuis une base vierge. Les scripts RLS/concurrence supposent encore leurs propres comptes (`seed.ts`) et une livraison postée. |
| ENV-01 | P2 | Node 27 alpha installé : `next dev` répond 500 sur toutes les pages | contourné (Node 24) ; à désinstaller |
| SEC-06 | P3 | `Origin` utilisé pour `redirectTo` d'invitation | ouvert |
| SEC-07 | P3 | HTML d'e-mail cron : nom du détaillant non échappé | ouvert |
| PERF-01 | P3 | Cron : requêtes N+1 en repli (`getUserById`) | ouvert |
| CFG-01 | P3 | Branche `beta/v1.3.0-beta` divergente de `master` | ouvert |

---

## P0

### SEC-01 — `create_consignment` exécutable sans autorisation
- **Fichiers** : `supabase/migrations/0020_create_consignment_rpc.sql` ; aucun `REVOKE` dans `supabase/migrations/`.
- **Preuve** : la fonction est `SECURITY DEFINER`, sans appel à `is_supplier()`. PostgreSQL accorde `EXECUTE` à `PUBLIC` par défaut ; aucune migration ne le retire. Les autres RPC (0006/0013) ont une garde interne, pas celle-ci.
- **Risque** : n'importe quel appelant disposant de la clé publique (anon) ou d'un compte détaillant peut créer des livraisons pour n'importe quel détaillant. Une livraison créée puis postée par le supplier fausse le stock. Aucune borne sur `qty_delivered` côté RPC (la contrainte `>= 0` de la table autorise 0).
- **Correction** : `0021_secure_create_consignment.sql` — garde `is_supplier()`, validation des items et du détaillant, `REVOKE` PUBLIC/anon, `GRANT` authenticated ; même `REVOKE` en défense en profondeur sur les autres RPC.
- **Vérifié sur base locale** (21 migrations, Supabase CLI) : avant `0021`, un appel **anonyme** et un appel de détaillant créent une livraison ; après `0021`, anon → `permission denied`, détaillant → `Access denied`, admin → OK. Assertions ajoutées à `scripts/rls-tests.ts` (14/14 OK).
- **Reste à faire** : appliquer `0021` sur le staging puis la production, sur validation du propriétaire (sauvegarde préalable). Test UI admin `/supplier/consignments` : le cycle DRAFT → POST → CANCEL des E2E passe sur base locale.

### OPS-01 — Le cron ne peut pas s'authentifier auprès de Vercel Cron
- **Fichiers** : `src/app/api/cron/monthly-reminder/route.ts`, `vercel.json`, `docs/admin-guide.md:182`.
- **Preuve** : la route n'acceptait que `x-cron-secret`. Vercel Cron envoie `Authorization: Bearer <CRON_SECRET>` et ne permet pas d'ajouter d'en-tête personnalisé. `admin-guide.md` documente `Authorization: Bearer`, le code et `docs/STATUS.md` documentent `x-cron-secret` : incohérence.
- **Risque** : sur Vercel, l'appel planifié reçoit 401 → aucun rappel mensuel envoyé, sans alerte.
- **Correction** : la route accepte les deux en-têtes (comparaison à temps constant conservée).
- **Validation** : consulter les logs Vercel Cron du dernier 4 du mois (code 401 attendu avant le correctif) ; après déploiement, déclencher le cron depuis le tableau de bord Vercel → réponse `cron_complete` ou `skipped`. `npm run cron:monthly-reminder` doit continuer à fonctionner.

---

## P1

### SEC-02 — Identifiants de test en clair
- **Fichiers** : `e2e/auth.setup.ts`, `e2e/auth.spec.ts`, 9 scripts dans `scripts/`, 5 fichiers `docs/archive/` (25 occurrences de mots de passe au total).
- **Preuve** : adresses e-mail et mots de passe codés en dur ; le compte fournisseur utilise l'adresse personnelle du propriétaire.
- **Indice fort (déduction, non vérifiée en production)** : `docs/CHANGELOG.md` (ligne 139) et l'ancien `scripts/update-supplier-email.ts` indiquent que le compte `supplier@test.local` a été renommé en l'adresse personnelle du propriétaire avec le **mot de passe de test « inchangé »**. Le compte administrateur de production a donc très probablement un mot de passe trivial et connu, publié dans les sources. C'est le compte qui peut tout faire (création de livraisons, lecture de tous les stocks, export).
- **Risque** : même avec un dépôt privé, un mot de passe aussi simple se devine ou se réutilise ; les valeurs restent dans l'historique git. Les comptes des E2E (détaillant « Coffee BouleDogue » réel) sont concernés de la même façon.
- **Action immédiate (propriétaire)** : changer le mot de passe du compte admin et du compte détaillant réel dans Supabase Auth (ou via « mot de passe oublié »), puis révoquer les sessions ; activer des mots de passe plus stricts et idéalement la protection contre les mots de passe divulgués dans Supabase Auth.
- **Correction proposée** : lire les identifiants depuis des variables d'environnement (`E2E_SUPPLIER_EMAIL`, etc.) ; **changer les mots de passe des comptes concernés** ; retirer les valeurs des docs ; envisager une purge d'historique (décision humaine, opération destructive).
- **Validation** : `grep` des anciennes valeurs → 0 résultat ; E2E toujours verts avec variables d'env.

### AUTH-01 — Boucle de redirection (utilisateur sans profil)
- **Fichier** : `src/proxy.ts` (ex-`middleware.ts`).
- **Preuve** : utilisateur authentifié sans ligne `profiles` → `/retailer/*` redirige vers `/login` ; sur `/login`, tout rôle ≠ `admin` redirigeait vers `/retailer/stock` → boucle.
- **Risque** : invitation dont la création de profil a échoué, ou profil supprimé → page inaccessible (ERR_TOO_MANY_REDIRECTS), sans message.
- **Correction** : ne rediriger depuis `/login` que pour les rôles connus. Les protections d'accès aux routes `/supplier` et `/retailer` sont inchangées.
- **Validation** : avec un compte sans profil, `/login` s'affiche ; comptes admin/détaillant : comportement inchangé (E2E `auth.spec.ts`).

### SEC-08 — Le Service Worker met en cache les pages authentifiées
- **Fichiers** : `public/sw.js`, `src/components/ServiceWorkerRegister.tsx`.
- **Preuve** : le gestionnaire `fetch` met en cache toute réponse `GET` OK de même origine, sauf `/api/` et `/auth/` (`cache.put`), puis la ressert en cas d'échec réseau (`caches.match`). Les pages `/supplier/*` et `/retailer/*` (et leurs charges RSC) y sont stockées. Aucun nettoyage du cache à la déconnexion.
- **Risque** : sur un poste ou un téléphone partagé, après déconnexion, les écrans de stock/ventes précédemment consultés restent lisibles hors ligne. Risque de pages périmées affichées comme à jour (stock).
- **Correction proposée** : ne mettre en cache que les ressources statiques (`/_next/static`, icônes, manifeste) ; exclure les routes authentifiées ; vider le cache à `signOut`. Incrémenter `CACHE_NAME`.
- **Validation** : connecté puis déconnecté, hors ligne, `/supplier/stocks` ne s'affiche pas depuis le cache (DevTools → Application → Cache Storage ne contient aucune page applicative).

### BIZ-01 — Annuler une livraison postée peut créer un stock négatif
- **Fichier** : `supabase/migrations/0013_fix_atomicity.sql` (`cancel_consignment`).
- **Preuve** : les mouvements d'annulation sont insérés sans vérifier le stock restant ; `create_sales_report` et `create_adjustment` protègent le stock négatif, pas `cancel_consignment`.
- **Risque** : si le détaillant a déjà déclaré des ventes, l'annulation fait passer le stock sous zéro et fausse les exports.
- **Correction proposée** : refuser (ou exiger un ajustement explicite) si `stock + reversal < 0`, avec verrou advisory comme les autres RPC.
- **Validation** : test de concurrence/RLS : livrer 10, vendre 4, annuler → refus.

### BIZ-02 — Ajustement positif libre pour le détaillant
- **Fichier** : `0013_fix_atomicity.sql` (`create_adjustment`).
- **Preuve** : un détaillant peut créer un ajustement positif sur son propre stock, sans plafond ni validation du supplier.
- **Risque** : stock fictif, puis ventes déclarées sur ce stock.
- **Décision à prendre** : est-ce voulu (régularisation d'inventaire) ? Options : ajustements positifs réservés au supplier, ou validation en deux temps.

---

## P2

- **UX-01 — Zoom bloqué** (`src/app/layout.tsx`) : `viewport.maximumScale = 1` empêche le zoom par pincement (WCAG 1.4.4). *Correction* : retirer `maximumScale`. *Validation* : zoom possible sur mobile.
- **UX-02 — Modal** (`src/components/Modal.tsx`) : fermeture par Échap et clic extérieur OK, mais pas de `role="dialog"`/`aria-modal`/`aria-labelledby`, pas de piège ni de restitution du focus, bouton « fermer » (icône seule) sans `aria-label`. Le `overflow` du `body` est remis à `unset` (écrase une valeur préexistante). *Validation* : parcours clavier et lecteur d'écran.
- **UX-03 — AuthGuard** (`src/components/AuthGuard.tsx`) : le contrôle de rôle est refait côté client en plus du proxy ; sur erreur il redirige silencieusement vers `/login`, sur rôle non autorisé vers `/`. L'état de chargement n'a pas de repli en cas d'échec réseau (spinner indéfini si la redirection ne part pas). Le proxy fait déjà l'autorisation : le garde client ne doit servir qu'à l'affichage. *Validation* : coupure réseau → message d'erreur affiché.
- **SEC-03 — Rate limiter** (`src/lib/rateLimiter.ts`) : `Map` en mémoire + `setInterval` ; chaque instance serverless a son propre compteur, remis à zéro à chaque démarrage à froid. Limite effective ≈ nulle sous charge. S'applique avant l'authentification et se base sur `x-forwarded-for`. *Correction* : limiter côté Vercel (WAF/firewall) ou stockage partagé ; *validation* : 6e appel en 1 min refusé sur plusieurs instances.
- **SEC-04 — Ledger** : `0014_ledger_immutability.sql` conserve `INSERT` et `DELETE` directs pour le supplier sur `stock_movements` (0015). Un admin peut contourner les contrôles de stock via l'API REST. *Correction* : retirer les politiques INSERT/DELETE directes, tout passer par les RPC ; ajouter un déclencheur interdisant `UPDATE`.
- **ARCH-01 — Duplication** : le bloc « jeton → utilisateur → rôle admin » est copié dans 4 routes `src/app/api/admin/*`. *Correction* : helper `requireAdmin(request)` partagé ; *validation* : mêmes codes 401/403.
- **ARCH-02 — `delete-retailer`** (`src/app/api/admin/delete-retailer/route.ts`) : vérifie l'absence de données, supprime le profil et l'utilisateur Auth, puis le détaillant, sans transaction. Si la dernière étape échoue, l'accès est perdu et le détaillant reste. Fenêtre de concurrence entre vérification et suppression. *Correction* : RPC unique transactionnelle, suppression Auth en dernier.
- **OPS-02 — Cron** : le journal est inséré en `SENT` avant l'envoi, puis passé en `FAILED` sans relance (contrainte d'unicité). Un échec Resend ponctuel = rappel perdu pour le mois. *Correction* : relancer les lignes `FAILED`.
- **SEC-05 — npm** : voir `SECURITY-REPORT.md`.
- **QUAL-01 — Entrées API** : pas de validation de format (e-mail, UUID, longueur). `create-retailer` renvoie `authError.message` au client (fuite d'information mineure, contredit QUAL-02 du commit `a50e9b0`). *Correction* : schéma de validation (zod) partagé.
- **TEST-01 — Tests** : E2E, `test:rls`, `test:concurrency` exigent un Supabase réel avec des comptes précis ; aucun test unitaire ; pas de script `lint`. La CI ne fait que build (typecheck ajouté en `chore/ci-node`).

## P3

- **SEC-06** : `redirectTo` construit depuis l'en-tête `Origin` (`create-retailer`). Atténué par la liste d'URL autorisées de Supabase ; préférer `NEXT_PUBLIC_APP_URL`.
- **SEC-07** : `retailerName` injecté tel quel dans le HTML de l'e-mail (saisi par l'admin) ; échapper.
- **PERF-01** : repli du cron en boucle séquentielle `auth.admin.getUserById` ; la RPC `get_missing_report_retailers` n'existe pas dans les migrations lues → le repli est le chemin normal. À vérifier en base.
- **CFG-02 — Vercel** (`vercel.json`) : seul un cron quotidien `0 6 * * *` est déclaré (la route filtre ensuite sur le jour du mois, `REMINDER_DAY_OF_MONTH`, 4 par défaut : cohérent). Pas de `maxDuration` pour la route cron, qui envoie les e-mails séquentiellement : un grand nombre de détaillants peut dépasser la limite de la fonction. Pas de région fixée (proximité avec la région Supabase à vérifier). Les variables d'environnement réelles du projet Vercel n'ont pas pu être contrôlées (voir RELEASE-CHECKLIST, section D).
- **CFG-01** : `origin/beta/v1.3.0-beta` (commit `e2a2e59`, mise à jour de dépendances) diverge de `master` ; à fusionner ou supprimer pour éviter deux lignes de beta.

---

## Constats issus des tests exécutés (base locale)

- **UX-05** (`src/app/retailer/sales-report/page.tsx`) : après un enregistrement réussi, `checkExistingReport()` retrouvait le rapport tout juste créé et remplaçait le message « ✓ Déclaration de ventes enregistrée » par « ℹ️ Rapport existant trouvé… ». Le rapport était bien créé mais l'utilisateur ne voyait jamais la confirmation. De plus, le minuteur de 3 s effaçait tout message ultérieur (ex. « Rapport supprimé »). *Preuve* : E2E `retailer.sales-report` en échec, puis passé après correctif.
- **TEST-02** : `scripts/rls-tests.ts` interrogeait `stock_declarations` et `statement_lines` (obsolètes depuis 0019) et un compte `supplier@test.local` absent du seed ; l'E2E `supplier.dashboard` attend un détaillant « chez gerald » propre à la base réelle ; l'E2E d'authentification attend un compte détaillant réel. Les suites RLS/concurrence supposent une livraison déjà postée. *Correction* : `rls-tests.ts` mis à jour ; à faire : seed complet et autonome (comptes, livraison postée, données attendues par les E2E) pour rendre les tests rejouables sans base réelle.
- **ENV-01** : avec Node v27.0.0-alpha, `next dev` répond 500 (`headers.hasOwnProperty is not a function`) sur toutes les pages ; sans erreur avec Node 24.22.3. Le poste doit utiliser Node 24 (`.nvmrc`).
- **Confirmé en exécution** : isolation de lecture entre détaillants (RLS), impossibilité pour un détaillant d'insérer/supprimer directement dans le ledger ou de supprimer un rapport hors RPC, et robustesse du double `post_consignment`, des ventes concurrentes dépassant le stock et de `post`+`cancel` concurrents (6/6).
- **Non confirmé** : BIZ-01, BIZ-02, ARCH-02, OPS-02, AUTH-01 (en navigateur), OPS-01 (cron réel), SEC-08 (en navigateur) : constats par lecture de code, non exécutés.

## Domaines audités sans défaut critique relevé (à confirmer par exécution)

- **Isolation des données** : politiques RLS lues (0002, 0007, 0011, 0015) — un détaillant ne lit que ses lignes via `my_retailer_id()` ; `profiles` en lecture seule pour le détaillant ; `vw_current_stock` en `security_invoker` (0012).
- **Concurrence** : verrous `FOR UPDATE` et `pg_advisory_xact_lock` par détaillant (0013) ; idempotence de `post_consignment`.
- **Sessions** : `getUser()` côté serveur (proxy, routes API), pas `getSession()`.
## UX/UI et responsive (analyse statique uniquement)

Aucune capture ni test sur appareil réel : constats issus de la lecture du code.
- Interface 100 % classes utilitaires Tailwind ; viewport `device-width` ; PWA (manifeste, icônes 192/512, `apple-touch-icon`).
- Tableaux : 7 pages contiennent un `<table>`, 5 d'entre elles ont un conteneur `overflow-x-auto`. **`src/app/retailer/adjustments/page.tsx` et `src/app/supplier/export/page.tsx` n'en ont pas** (un autre mécanisme de défilement n'est pas exclu) : risque de débordement horizontal sur mobile (UX-04, P2, à vérifier visuellement). Critère : aucun défilement horizontal de la page entière à 375 px de large.
- Points d'accessibilité relevés : UX-01, UX-02, UX-03 ; 43 occurrences de `label`/`aria-*`/`alt` sur 12 fichiers, ce qui suggère une couverture partielle des formulaires (à vérifier page par page).
- À faire avec un navigateur : passes Lighthouse (accessibilité, PWA) et revue visuelle mobile/tablette/bureau de `/login`, `/retailer/*`, `/supplier/*`.

## Configuration Supabase et Vercel

- **Dépôt** : migrations 0001–0020 lues (RLS, RPC, storage), `vercel.json`, `next.config.js`, CI. Voir SEC-01, SEC-04, CFG-02.
- **Non vérifiable depuis le code** : URL de redirection autorisées et SMTP côté Supabase Auth, politiques réellement appliquées en base (la migration 0011 a été partiellement appliquée une fois, cf. en-tête de 0015 : l'état réel est à comparer au dépôt), variables d'environnement et version Node du projet Vercel. Procédure : `supabase db diff` / comparaison des politiques en staging, relevé des variables Vercel.

## Documentation

- Incohérence sur l'en-tête d'authentification du cron entre `docs/admin-guide.md` (Bearer) et `docs/STATUS.md`, `docs/architecture-reminders.md`, `docs/beta-ops-checklist.md` (`x-cron-secret`) : à aligner après `fix/cron-vercel-auth`.
- `docs/archive/` contient des identifiants de test (SEC-02).
- Guides utilisateur et admin présents (`docs/user-guide.md`, `docs/admin-guide.md`) ; non relus en détail pour l'exactitude fonctionnelle.
