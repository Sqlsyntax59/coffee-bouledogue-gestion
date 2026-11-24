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

## Documentation
- `docs/beta-next` · ce dossier.

## Non modifié
Fonctionnalités métier, schéma existant, données, `master`.
