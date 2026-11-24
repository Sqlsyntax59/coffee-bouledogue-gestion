# RELEASE CHECKLIST — 1.4.0-beta.1

Cocher uniquement ce qui a été **effectivement fait et vérifié**. État au 2026-11-24. Verdict global : `GO-NO-GO.md` (GO staging, NO-GO production).

## A. Code, dépendances, environnement
- [x] Branche d'intégration `release/1.4.0-beta.1` construite depuis `master` (16 fusions sans conflit)
- [x] Installation reproductible (`npm ci`), typecheck, build de production sur la branche intégrée
- [x] Node : 24 LTS recommandé (24 et 26 en LTS au 2026-11-24) ; `.nvmrc`, CI, `engines >=22 <27` + `engine-strict`
- [x] Dépendances mises à jour dans leurs plages ; `npm audit` : 0 critique, 0 haute, 5 modérées acceptées (chaîne de build Sentry/glob)
- [x] `beta/v1.3.0-beta` analysée (dépendances seulement) et reprise ; version 1.4.0-beta.1
- [ ] PR relue et fusionnée par le propriétaire (la PR #1 est remplacée par la PR de release)
- [ ] Version Node du projet Vercel alignée sur 24

## B. Sécurité
- [x] SEC-01 (P0) corrigé (migration 0021), reproduit avant / refusé après, protégé par tests
- [x] Durcissement anon (migration 0024), BIZ-01 (0022), ARCH-02 (0023) : écrits et validés **en local**
- [x] SEC-08 (Service Worker), AUTH-01 (boucle), OPS-01/02 (cron), QUAL-01/ARCH-01 (routes admin) : corrigés et protégés par tests
- [x] Identifiants retirés du code (E2E, scripts, docs d'archive) ; seeds protégés contre les bases distantes
- [x] Mots de passe des comptes réels (admin et détaillant) : **non remplacés, risque SEC-02 accepté par le propriétaire (2026-11-24)** ; mesures atténuantes recommandées dans `GO-NO-GO.md`
- [ ] Historique git : décision sur la réécriture (opération destructive, autorisation requise)
- [ ] Ancien token GitHub révoqué, nouveau limité au dépôt
- [ ] Décision BIZ-02 (D1 à D5, `BIZ-02-SPEC.md`)

## C. Tests (branche intégrée, base Supabase locale vierge)
- [x] Migrations : 24 appliquées, 8/8 tests structurels
- [x] RLS 14/14 · concurrence 6/6 · RPC/ledger 20/20
- [x] Playwright 48/48 sur le serveur de production : E2E métier, API admin, cron, sécurité navigateur, responsive 375 px, zoom
- [x] Vérification par mutation : 12 correctifs sur 12 détectés par les tests
- [ ] Mêmes suites ou test de fumée sur le **staging** (`STAGING-DEPLOYMENT.md` §4)
- [ ] Job CI exécutant les suites base de données (Supabase CLI sur GitHub Actions)
- [ ] Lecteur d'écran, Lighthouse, appareils réels, invitation/réinitialisation de mot de passe de bout en bout, envoi réel d'e-mails

## D. Exploitation (propriétaire)
- [ ] Sauvegarde de la base + restauration testée sur le staging (`BACKUP-RESTORE.md`)
- [ ] État réel des migrations et des politiques RLS comparé au dépôt (`APPLY-MIGRATIONS.md` §3)
- [ ] Migrations 0021 → 0024 appliquées sur le staging, puis la production, **avant** le déploiement du code
- [ ] Variables d'environnement Vercel : `CRON_SECRET`, `RESEND_API_KEY`, `NEXT_PUBLIC_SITE_URL`, Supabase, Sentry
- [ ] Cron : exécution constatée dans les logs Vercel (200, pas 401)
- [ ] `REMINDER_FROM_EMAIL` sur un domaine vérifié chez Resend
- [ ] URL de redirection Auth Supabase limitées au domaine concerné

## E. Documentation et publication
- [x] `docs/CHANGELOG.md` : entrée 1.4.0-beta.1
- [x] Procédures : migrations, sauvegarde/restauration, staging, retour arrière
- [x] Rapport GO / NO-GO, STATUS
- [ ] `docs/STATUS.md` (ancien) et `admin-guide.md` alignés sur l'en-tête d'authentification du cron
- [ ] Sort du tag `v1.3.0-beta` et de la branche `beta/v1.3.0-beta` décidé (non touchés)
- [ ] Tag/release 1.4.0-beta.1 créé par le propriétaire après la production
