# TEST REPORT — beta-next

Date : 2026-11-24 · Poste : Windows 11, Node v27.0.0-alpha (non LTS), npm 12.1.0.

## Exécuté

| Vérification | Branche | Résultat |
|--------------|---------|----------|
| `npm install` + `npm audit fix` | `chore/audit-fix` | OK — 34 → 7 vulnérabilités |
| `npm run build` | `chore/audit-fix` | OK — 22 routes |
| `npm install next@16.4.6` | `chore/next-16` | OK |
| `npm run build` (Next 16) | `chore/next-16` | OK — mêmes 22 routes qu'avant (21 pages statiques générées contre 22 avec Next 15, écart non analysé) ; avertissement « middleware déprécié » |
| `tsc --noEmit` | `chore/proxy-migration` | OK (code retour 0) |
| `npm run build` | `chore/proxy-migration` | OK — avertissement de dépréciation disparu, « Proxy (Middleware) » listé |
| `tsc --noEmit` | `chore/ci-node`, `fix/cron-vercel-auth`, `fix/proxy-no-redirect-loop` | OK (code retour 0) |
| `npm audit` (Next 16) | `chore/next-16` | 5 modérées restantes, voir SECURITY-REPORT |

Le build local n'utilise pas de vraies clés Supabase ; il valide la compilation et la génération des pages, pas le fonctionnement.

## Blocage constaté pour les tests nécessitant Supabase

Vérifié sur ce poste le 2026-11-24 : Docker absent, CLI Supabase non installée, `.env.local` contenant encore les valeurs d'exemple (`https://your-project-id.supabase.co`). Les suites ci-dessous ne peuvent donc **pas** tourner ici, ni en local ni contre un staging. Aucun accès au Supabase du propriétaire n'a été demandé ni utilisé, et rien n'a été exécuté contre la production.

Déblocage possible : (a) clés d'un projet Supabase de **staging** dans `.env.local`, ou (b) installer Docker Desktop + Supabase CLI et lancer `supabase start` (les 20 migrations s'appliquent à une base locale jetable).

## Non exécuté (et pourquoi)

| Suite | Commande | Prérequis manquant |
|-------|----------|--------------------|
| E2E Playwright (auth, retailer, supplier : 6 fichiers) | `npm run test:e2e` | Supabase réel (staging) + comptes de test précis ; navigateurs Playwright à installer |
| Tests RLS | `npm run test:rls` | Supabase + clé service |
| Tests de concurrence | `npm run test:concurrency` | Supabase + clé service |
| Test cron | `npm run cron:monthly-reminder` | App lancée + `CRON_SECRET` |
| Lint | — | aucun script `lint` dans le projet |
| Tests unitaires | — | aucun n'existe |

**Aucun de ces tests n'a été lancé : ils ne doivent pas être considérés comme réussis.**

## À exécuter avant la bêta (sur un Supabase de **staging**, jamais la production)

1. Remplir `.env.local` avec les clés du projet de staging.
2. `npx playwright install` puis `npm run test:e2e`.
3. `npm run test:rls` et `npm run test:concurrency`.
4. Appliquer `0021_secure_create_consignment.sql` sur le staging, puis ajouter au test RLS : appel `create_consignment` en anon et en détaillant (refus attendu), et en admin (OK).
5. Test manuel : compte sans profil → `/login` accessible (AUTH-01) ; invitation, réinitialisation de mot de passe.
6. Test cron : déclencher depuis Vercel (en-tête `Authorization: Bearer`).

## Écarts connus de la couverture

Pas de test pour : annulation de livraison avec stock insuffisant (BIZ-01), suppression de détaillant en échec partiel (ARCH-02), rappels cron en échec (OPS-02), responsive/accessibilité.
