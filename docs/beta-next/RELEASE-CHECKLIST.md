# RELEASE CHECKLIST — beta-next

Cocher uniquement ce qui a été **effectivement fait et vérifié**. État au 2026-11-24.

## A. Code et dépendances
- [ ] PR #1 relue et mergée par le propriétaire
- [ ] Branches Next 16 / proxy / CI relues et mergées (ordre : voir ROADMAP)
- [x] `tsc --noEmit` OK (sur les branches modifiées)
- [x] `npm run build` OK (Next 16, `proxy.ts`)
- [x] Statut LTS confirmé (24 et 26 en LTS au 2026-11-24 ; recommandation : 24)
- [ ] Version Node du projet Vercel alignée sur 24
- [ ] Service Worker : exclure les pages authentifiées du cache (SEC-08)
- [ ] Accessibilité : zoom autorisé, `Modal` accessible (UX-01, UX-02)
- [ ] Revue visuelle mobile (375 px) des pages avec tableaux, dont `retailer/adjustments` et `supplier/export` (UX-04)
- [ ] Décision documentée sur les 5 vulnérabilités modérées Sentry/glob (proposition : accepter)

## B. Sécurité
- [ ] Migration `0021` relue, appliquée sur **staging**, testée (anon, détaillant, admin)
- [ ] Migration `0021` appliquée en production (validation explicite du propriétaire)
- [ ] Mots de passe des comptes de test changés ; identifiants retirés des e2e/scripts/docs (SEC-02)
- [ ] Ancien token GitHub révoqué, nouveau limité au dépôt
- [ ] Décision BIZ-02 (ajustements positifs) prise
- [ ] Garde stock négatif sur `cancel_consignment` (BIZ-01)

## C. Tests
- [x] `npm run test:e2e` — 16/16 sur **base locale** (après correctif UX-05 et jeu de données local)
- [x] `npm run test:rls` — 14/14 sur **base locale**, migration 0021 appliquée
- [x] `npm run test:concurrency` — 6/6 sur **base locale**
- [x] SEC-01 reproduit avant `0021` (anon et détaillant autorisés) et refusé après, sur base locale
- [ ] Mêmes suites sur le **staging** (Supabase réel, données réelles)
- [ ] Seed autonome pour rejouer les E2E sans données de production (TEST-02)
- [ ] Compte sans profil : `/login` accessible, pas de boucle
- [ ] Invitation et réinitialisation de mot de passe bout en bout

## D. Exploitation
- [ ] Variables d'environnement Vercel : `CRON_SECRET`, `RESEND_API_KEY`, `APP_URL`/`NEXT_PUBLIC_SITE_URL`, Supabase, Sentry
- [ ] Cron : exécution constatée dans les logs Vercel (code 200, pas 401)
- [ ] `REMINDER_FROM_EMAIL` sur un domaine vérifié chez Resend
- [ ] URL de redirection Auth Supabase limitées au domaine de production
- [ ] Sauvegarde de la base avant toute migration de production

## E. Documentation et publication
- [ ] `docs/CHANGELOG.md` principal mis à jour pour la bêta
- [ ] `docs/STATUS.md` et `admin-guide.md` alignés sur l'en-tête d'auth du cron
- [ ] Sort de la branche `beta/v1.3.0-beta` décidé
- [ ] Tag/release créé (par le propriétaire)
