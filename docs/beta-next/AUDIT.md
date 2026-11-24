# AUDIT — Depot Supervision (beta-next)

Date : 2026-11-24 · Base : `master` @ `6528a0f` · Stack : Next 16.4.6, React 19, Supabase, Sentry, Playwright.

Périmètre de cette passe : lecture statique du code (`src/`, `supabase/migrations/`, config, CI). **Aucune exécution contre une base Supabase** : tout ce qui touche au comportement réel (RLS, RPC, E2E) est marqué « à vérifier ».

Priorités : **P0** critique · **P1** majeur · **P2** amélioration · **P3** optimisation.
Statut : `corrigé (branche)` = correctif prêt, non mergé · `ouvert` = non traité.

## Synthèse

| ID | P | Sujet | Statut |
|----|---|-------|--------|
| SEC-01 | P0 | RPC `create_consignment` sans garde ni REVOKE | corrigé (branche `fix/rpc-create-consignment-guard`, **migration non appliquée**) |
| OPS-01 | P0 | Cron : en-tête d'auth incompatible avec Vercel Cron | corrigé (branche `fix/cron-vercel-auth`) |
| SEC-02 | P1 | Identifiants de test en clair dans le dépôt (e2e, scripts, docs) | ouvert |
| AUTH-01 | P1 | Boucle de redirection pour utilisateur sans profil | corrigé (branche `fix/proxy-no-redirect-loop`) |
| BIZ-01 | P1 | `cancel_consignment` peut rendre le stock négatif | ouvert |
| BIZ-02 | P1 | Un détaillant peut s'ajouter du stock via `create_adjustment` | ouvert (décision métier) |
| SEC-03 | P2 | Rate limiter en mémoire inefficace sur Vercel | ouvert |
| SEC-04 | P2 | Ledger « immuable » mais INSERT/DELETE ouverts au supplier en direct | ouvert |
| ARCH-01 | P2 | Code d'auth admin dupliqué dans 4 routes | ouvert |
| ARCH-02 | P2 | `delete-retailer` non atomique | ouvert |
| OPS-02 | P2 | Cron : un rappel en échec n'est jamais relancé | ouvert |
| SEC-05 | P2 | 5 vulnérabilités npm modérées (chaîne Sentry/glob) | ouvert (accepté, voir SECURITY-REPORT) |
| QUAL-01 | P2 | Pas de validation d'entrée structurée sur les routes API | ouvert |
| TEST-01 | P2 | Aucun test exécuté sans Supabase ; pas de lint | ouvert |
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
- **Validation** : (1) appel anon de `create_consignment` → refus ; (2) appel par un détaillant → `Access denied` ; (3) création par l'admin depuis l'UI `/supplier/consignments` → OK ; (4) `npm run test:rls` étendu à ce cas. **À vérifier sur une base de staging avant la production** : le SQL n'a pas été exécuté.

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
- **Risque** : dépôt privé aujourd'hui, mais les secrets restent dans l'historique git. Si ces comptes existent en production avec ces mots de passe, ils sont compromis dès que le dépôt est partagé ou rendu public.
- **Correction proposée** : lire les identifiants depuis des variables d'environnement (`E2E_SUPPLIER_EMAIL`, etc.) ; **changer les mots de passe des comptes concernés** ; retirer les valeurs des docs ; envisager une purge d'historique (décision humaine, opération destructive).
- **Validation** : `grep` des anciennes valeurs → 0 résultat ; E2E toujours verts avec variables d'env.

### AUTH-01 — Boucle de redirection (utilisateur sans profil)
- **Fichier** : `src/proxy.ts` (ex-`middleware.ts`).
- **Preuve** : utilisateur authentifié sans ligne `profiles` → `/retailer/*` redirige vers `/login` ; sur `/login`, tout rôle ≠ `admin` redirigeait vers `/retailer/stock` → boucle.
- **Risque** : invitation dont la création de profil a échoué, ou profil supprimé → page inaccessible (ERR_TOO_MANY_REDIRECTS), sans message.
- **Correction** : ne rediriger depuis `/login` que pour les rôles connus. Les protections d'accès aux routes `/supplier` et `/retailer` sont inchangées.
- **Validation** : avec un compte sans profil, `/login` s'affiche ; comptes admin/détaillant : comportement inchangé (E2E `auth.spec.ts`).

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
- **CFG-01** : `origin/beta/v1.3.0-beta` (commit `e2a2e59`, mise à jour de dépendances) diverge de `master` ; à fusionner ou supprimer pour éviter deux lignes de beta.

---

## Domaines audités sans défaut critique relevé (à confirmer par exécution)

- **Isolation des données** : politiques RLS lues (0002, 0007, 0011, 0015) — un détaillant ne lit que ses lignes via `my_retailer_id()` ; `profiles` en lecture seule pour le détaillant ; `vw_current_stock` en `security_invoker` (0012).
- **Concurrence** : verrous `FOR UPDATE` et `pg_advisory_xact_lock` par détaillant (0013) ; idempotence de `post_consignment`.
- **Sessions** : `getUser()` côté serveur (proxy, routes API), pas `getSession()`.
- **Non audités** (hors budget de cette passe) : UX/UI et responsive (pages `src/app/**`), accessibilité, contenu des politiques de `0011`, configuration réelle du projet Vercel et Supabase (URL de redirection autorisées, SMTP).
