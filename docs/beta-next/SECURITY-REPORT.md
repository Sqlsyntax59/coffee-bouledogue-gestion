# SECURITY REPORT — beta-next

Date : 2026-11-24 · Détail des constats applicatifs : voir `AUDIT.md` (SEC-01 à SEC-07, AUTH-01).

## 1. Dépendances (`npm audit`)

| Étape | Total | Critiques | Hautes | Modérées |
|-------|------:|----------:|-------:|---------:|
| `master` (départ) | 34 | 2 | 12 | 18 |
| après `npm audit fix` (PR #1) | 7 | 0 | 1 | 6 |
| après Next 16.4.6 (`chore/next-16`) | **5** | 0 | 0 | 5 |

Corrigé : `next` (critique), `@sentry/nextjs` (critique), `postcss` (haute, via `next`), et les hautes indirectes (`rollup`, `ws`, `sharp`, `nanoid`, `minimatch`, `picomatch`, etc.).

### 5 vulnérabilités restantes (toutes modérées)

`@sentry/nextjs` → `@sentry/bundler-plugin-core` / `@sentry/webpack-plugin` → `glob` (9.0.0–14.0.1) → `minimatch` (7.0.0–11.0.0).
- `glob` : annulation `AbortSignal` contournable (GHSA-3g3m-2fjr-6pw4).
- `minimatch` : déni de service par amplification (GHSA-g3hv-75wg-m249).
- **Exposition réelle faible** : ces paquets sont utilisés au **build** par le plugin Sentry (upload des sourcemaps), jamais avec des données utilisateur en production.
- **`npm audit fix` ne les résout pas** : il propose de rétrograder `@sentry/nextjs` vers 10.76.1, ce qui réintroduit la même chaîne (testé : toujours 5 modérées, changement annulé). `--force` non utilisé.
- **Décision** : accepter et surveiller. Réévaluer à la prochaine version de `@sentry/nextjs`.

Scripts d'installation bloqués par npm (`allowScripts`) : `@sentry/cli` (postinstall) et `sharp` en `npm install`. Le build local passe ; à approuver explicitement (`npm install-scripts approve`) si l'upload de sourcemaps Sentry est souhaité.

## 2. Node.js

- Poste de développement : `v27.0.0-alpha` (version instable, **à ne pas utiliser**).
- CI : Node 20 (fin de vie annoncée : avril 2026) → passé à **24** dans `chore/ci-node`.
- **Statut vérifié le 2026-11-24** ([nodejs.org/about/releases](https://nodejs.org/about/releases/), [calendrier des versions](https://nodejs.org/en/blog/announcements/evolving-the-nodejs-release-schedule)) : Node **26** est LTS depuis octobre 2026 (sortie avril 2026) ; Node **24** est toujours une ligne LTS. Node 27 (alpha) est la version installée sur le poste : à désinstaller.
- **Recommandation** : **Node 24** pour la bêta (ligne LTS déjà éprouvée, compatibilité Next 16 / Sentry / Vercel). Évaluer Node 26 après la bêta, quand la CI aura passé dessus. Les dates de fin de vie exactes de la ligne 24 ne figurent pas dans les sources consultées : à lire dans le calendrier officiel.
- `.nvmrc` = `24`, `engines.node = ">=22"`. Next 16 exige ≥ 20.9. Vérifier la version Node configurée dans le projet Vercel (non accessible depuis ce poste).

## 3. Secrets

- `.env.local` créé localement à partir de `.env.example`, **ignoré par git** (vérifié dans `.gitignore`). Aucune valeur réelle n'a été committée par cette session.
- **Constat** : mots de passe de comptes de test en clair dans `e2e/`, `scripts/`, `docs/archive/` (SEC-02, P1). Action requise du propriétaire : changer ces mots de passe si les comptes existent en production.
- **Token GitHub** : un token d'accès personnel a été collé dans la conversation de travail le 24/11/2026. Il doit être considéré comme compromis : révoquer et régénérer (non vérifié par cette session s'il l'a été).

## 4. Authentification et autorisation

- Proxy (`src/proxy.ts`) : `getUser()` côté serveur, contrôle de rôle sur `/supplier` et `/retailer`. Logique conservée à l'identique lors de la migration `middleware` → `proxy` (seul le nom de fonction change). Correctif AUTH-01 sur une branche séparée.
- Routes `/api/admin/*` : jeton Bearer vérifié via `auth.getUser`, rôle `admin` relu en base avec la clé service. Cohérent. Duplication et absence de validation d'entrée (ARCH-01, QUAL-01).
- Cron : comparaison à temps constant ; accepte désormais aussi `Authorization: Bearer` (OPS-01).

## 5. Base de données (RLS / RPC)

- RLS activé sur toutes les tables lues ; isolation par `my_retailer_id()` ; `vw_current_stock` en `security_invoker`. **Vérifié en exécution sur base locale** : un détaillant ne voit que ses propres lignes, ne peut ni insérer ni supprimer dans le ledger, ni supprimer un rapport hors RPC (14/14).
- **Écart critique reproduit** : `create_consignment` sans garde (SEC-01). Sur base locale avant `0021`, un appel **anonyme** et un appel de détaillant créent une livraison ; après `0021` ils sont refusés. Migration `0021` **non appliquée** en staging/production.
- Les 21 migrations s'appliquent sans erreur sur une base vierge. L'état réel des politiques en production n'a pas été comparé (pas d'accès) : la migration 0011, partiellement appliquée une fois selon 0015, justifie une comparaison.
- Défense en profondeur : `REVOKE` PUBLIC/anon sur les autres RPC (inclus dans `0021`).
- Le ledger autorise encore INSERT/DELETE directs au supplier (SEC-04).

## 6. En-têtes HTTP

`next.config.js` : `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`. **Absents** : `Content-Security-Policy`, `Strict-Transport-Security` (Vercel ajoute HSTS sur les domaines `vercel.app`, à confirmer pour un domaine personnalisé). CSP : amélioration P2 à étudier (Sentry, Supabase, images).

## 7. Non vérifié

Aucun scan dynamique, aucun test d'intrusion, aucun accès à la configuration Supabase/Vercel réelle (URL de redirection Auth, SMTP, politiques Storage effectives). Les tests base de données ont été joués sur une base locale jetable, jamais sur staging ni production.
