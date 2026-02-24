# Roadmap — Depot Supervision

**Projet**: Depot Supervision (GestionStock)
**Stack**: Next.js 15 + Supabase + Vercel
**Dernière mise à jour**: 2026-02-24

---

## Vision Produit

Système de gestion de consignation CBD pour fournisseur et buralistes, avec suivi stock temps réel via ledger immutable et déclarations mensuelles simplifiées.

---

## ✅ v1.0.0 — MVP Core (DONE)
**Date**: 2026-01-18
**Statut**: ✅ LIVRÉ

### Fonctionnalités Livrées

**Supplier (Admin)**
- ✅ Dashboard avec vue retailers + stocks temps réel
- ✅ Gestion retailers (CRUD + création accès login)
- ✅ Gestion produits (CRUD + activer/désactiver + suppression protégée)
- ✅ Gestion consignments (workflow DRAFT/POSTED/CANCELLED)
- ✅ Consultation stocks par retailer + ledger détaillé
- ✅ Export CSV par période et retailer

**Retailer (Buraliste)**
- ✅ Login email/mot de passe
- ✅ Dashboard avec stock actuel
- ✅ Consultation stock (lecture seule)
- ✅ Déclaration mensuelle ventes avec anti-negative stock
- ✅ Historique ledger (lecture seule)
- ✅ Ajustements manuels stock

**Technique**
- ✅ Système ledger (single source of truth)
- ✅ RLS Supabase (isolation stricte supplier/retailer)
- ✅ Tests RLS automatisés (11/11 pass)
- ✅ Migrations DB complètes (10 migrations)
- ✅ Build production passing
- ✅ Watermark branding + logo agrandi login

### Métriques
- Build time: 5.3s
- Tests RLS: 11/11 pass
- TypeScript: 0 errors
- Deployment: Vercel auto

---

## ✅ v1.0.1 — Auth Evolution + RLS Optimization (DONE)
**Date**: 2026-01-20
**Statut**: ✅ LIVRÉ

### Fonctionnalités Livrées

**Authentification Complète**
- ✅ Login classique (email + mot de passe)
- ✅ Remember me checkbox (UI)
- ✅ Forgot password flow (envoi email reset)
- ✅ Password recovery mode (nouveau mot de passe) — FONCTIONNEL
- ✅ Détection token recovery depuis URL hash Supabase
- ✅ 3-state UI machine (login/forgot/recovery)
- ✅ Suspense boundary Next.js 15 (useSearchParams)
- ✅ Fix password recovery redirect avec paramètre `?type=recovery`

**UX Améliorée**
- ✅ Redirect retailers vers `/retailer/stock` au lieu de `/retailer`
- ✅ Messages d'erreur explicites (Invalid credentials)
- ✅ Loading states sur tous les boutons
- ✅ Délai 100ms post-login pour persistence session

**Emails Supabase**
- ✅ Configuration email templates Supabase
- ✅ Secure password change activé
- ✅ Redirect URL configurée vers `/login?type=recovery`

**Database & Security**
- ✅ Migration 0011 : Optimisation RLS (0 warnings performance)
  - auth_rls_initplan éliminé (auth.uid() wrappé en subquery)
  - multiple_permissive_policies éliminé (fusion policies avec OR logic)
- ✅ Migration 0012 : Fix security_definer_view
  - vw_current_stock recréée avec security_invoker=true
- ✅ Script update-supplier-email.ts (utilitaire Admin API)

### Métriques
- Commits: 7 (chore, feat, fix)
- Migrations: 2 (0011, 0012)
- Files modified: Auth flow + RLS policies
- RLS Tests: 11/11 PASSING
- Supabase Warnings: 0 (auth_rls_initplan, multiple_permissive_policies)
- Supabase Errors: 0 (security_definer_view)
- Deployment: Vercel auto depuis master

---

## 🟡 Beta Interne — Validation Pilote (NEXT)
**Dates**: 2026-01-21 → 2026-02-04 (2 semaines)
**Statut**: 🟡 À DÉMARRER

### Objectifs
- Valider le système avec 3-5 retailers pilotes
- Recueillir feedback utilisateur
- Corriger bugs critiques sous 24h
- Stabiliser avant beta élargie

### Participants
- 1 compte supplier (fournisseur/admin)
- 3-5 retailers volontaires (buralistes)

### Critères de Succès
- [ ] Build et déploiement production sans erreur
- [ ] Tous les retailers peuvent se connecter
- [ ] Au moins 2 livraisons créées et postées
- [ ] Au moins 3 déclarations mensuelles soumises
- [ ] Export CSV fonctionne avec données cohérentes
- [ ] Aucun bug bloquant
- [ ] Feedback utilisateur positif (>3/5)

### Actions Prioritaires
1. Créer comptes retailers pilotes via `/supplier/retailers`
2. Envoyer credentials + mini user guide
3. Onboarding call (15 min) : démonstration interface retailer
4. Créer premières livraisons réelles
5. Suivre utilisation quotidienne (logs + Sentry optionnel)
6. Recueillir feedback (formulaire ou appel)
7. Itérer sur UX si nécessaire

### Risques Identifiés
| Risque | Probabilité | Mitigation |
|--------|-------------|------------|
| Retailers ne comprennent pas l'interface | Medium | User guide + onboarding call |
| Bug critique en production | Low | Tests RLS + monitoring actif |
| Performance lente | Low | Indexes DB optimisés |

---

## 🔵 Beta Élargie — Adoption Complète (PLANNED)
**Dates**: 2026-02-05 → 2026-02-18 (2 semaines)
**Statut**: 🔵 PLANIFIÉ

### Objectifs
- Onboarder tous les retailers partenaires (10-20)
- Atteindre >80% adoption (déclarations mensuelles)
- Stabiliser pour production

### Critères de Succès
- [ ] Au moins 80% des retailers ont fait une déclaration
- [ ] Moins de 5 bugs mineurs reportés
- [ ] Feedback utilisateur positif (>3/5)
- [ ] Performance acceptable (<2s page load)
- [ ] Support réactif (<24h réponse)

### Actions
1. Créer tous les comptes retailers restants
2. Email onboarding + lien guide
3. Support réactif (email + téléphone)
4. Monitoring actif des erreurs
5. Itérations rapides sur feedback

---

## 🟢 Production Stable — Utilisation Normale (PLANNED)
**Date de début**: 2026-02-19
**Statut**: 🟢 PLANIFIÉ

### Objectifs
- Utilisation quotidienne normale
- 100% retailers onboardés
- Déclarations mensuelles régulières (>90% compliance)

### Critères de Succès
- [ ] 100% retailers onboardés
- [ ] Déclarations mensuelles >90% compliance
- [ ] Aucun bug critique
- [ ] Temps de réponse support <4h
- [ ] Uptime >99%

### Maintenance
- Support email/téléphone
- Corrections bugs non-critiques (itérations 2 semaines)
- Améliorations UX basées sur feedback
- Surveillance monitoring (Sentry, Vercel Analytics)

---

## ✅ v1.2.0 — Thumbnails + Export PDF (DONE)
**Date**: 2026-02-24
**Statut**: ✅ LIVRÉ

### Fonctionnalités Livrées

**Miniatures Produits**
- ✅ Upload et compression client-side (Canvas API, 512px, JPEG 80%)
- ✅ Supabase Storage bucket `product-images` (public read, supplier write)
- ✅ Migration 0017 (thumbnail_path) + 0018 (storage policies)
- ✅ Affichage sur toutes les pages supplier et retailer
- ✅ Dropdown custom avec miniatures (page ajustements)

**Export Enrichi**
- ✅ Mode Détail : traçabilité ligne par ligne (date, heure, type, quantité, note)
- ✅ Mode Synthèse : totaux agrégés par produit
- ✅ Format PDF : A4 paysage, branding violet, badges colorés, totaux
- ✅ Format CSV : BOM UTF-8, nom fichier avec retailer et période
- ✅ Zéro dépendance ajoutée

**CI/CD**
- ✅ Fix CI : placeholder SUPABASE_SERVICE_ROLE_KEY
- ✅ GitHub Actions actif sur push master

**Corrections**
- ✅ Fix unicode escapes (\u00e9 → é)

### Métriques
- Commits: 6
- Migrations: 2 (0017, 0018)
- Files modified/created: ~15
- Build: passing

---

## 🔮 Future — v1.3 et au-delà (BACKLOG)

### v1.3 — Monitoring et Graphiques
**Statut**: 🔮 BACKLOG (non engagé)

**Fonctionnalités Envisagées**
- Graphiques dashboard supplier (évolution stocks)
- Sentry error tracking production
- Vercel Analytics ou Plausible
- Logs d'audit (actions admin)

**Priorité**: Medium
**Estimation**: 2-3 semaines
**Dépend de**: Feedback beta + ressources disponibles

---

### v1.4 — Tests Automatisés
**Statut**: 🔮 BACKLOG (non engagé)

**Fonctionnalités Envisagées**
- Tests E2E Playwright automatisés
- Tests unitaires (Vitest)

**Priorité**: Medium
**Estimation**: 1-2 semaines

---

### v2.0 — Évolutions Majeures
**Statut**: 🔮 VISION (non planifié)

**Fonctionnalités Envisagées**
- Multi-fournisseur (plusieurs suppliers)
- API publique REST avec API keys
- Webhooks (consignment posted, sales report submitted)
- Intégration comptabilité (Sage, QuickBooks)
- Mobile app native (React Native)
- Multi-langue (FR/EN)
- Dark mode

**Priorité**: Low
**Estimation**: 3-6 mois
**Dépend de**: Adoption produit + ROI validé

---

## 🚫 Hors Périmètre (OUT OF SCOPE)

Ces fonctionnalités sont **explicitement exclues** du produit :

- ❌ POS (point de vente)
- ❌ Ventes unitaires en temps réel
- ❌ Tarification ou prix produits
- ❌ Commissions ou calculs rémunération
- ❌ Paiement ou facturation
- ❌ Comptabilité ou fiscal
- ❌ Gestion multi-entrepôts

**Raison** : MVP focalisé sur la supervision de consignation uniquement.

---

## 📊 Métriques de Succès (Post-Launch)

### Usage Metrics
- **Adoption rate** : % retailers ayant fait au moins 1 déclaration (target: >80%)
- **Monthly compliance** : % retailers déclarant chaque mois (target: >90%)
- **Login frequency** : Retailers se connectent au moins 1x/mois (target: 100%)

### Technical Metrics
- **Uptime** : % disponibilité (target: >99%)
- **Page load time** : Médiane (target: <2s)
- **Error rate** : % requêtes en erreur (target: <1%)
- **Build time** : Temps CI/CD (target: <5min)

### User Satisfaction
- **NPS (Net Promoter Score)** : Survey après 1 mois (target: >40)
- **Support tickets** : Nombre tickets/mois (target: <10)
- **Feature requests** : Nombre demandes (prioritization)

---

## 📅 Timeline Visuel

```
2026-01-01 ────────────────────> 2026-01-18 ────> 2026-01-20 ────> 2026-02-04 ────> 2026-02-18 ────> 2026-02-19+
   │                                  │                │                │                │                │
   │ MVP Development                  │ v1.0.0         │ v1.0.1         │ Beta Interne   │ Beta Élargie   │ Production
   │ [==================]            │ DONE           │ DONE           │ NEXT           │ PLANNED        │ PLANNED
   │ 100%                             │                │                │                │                │
```

---

## 🔄 Processus de Mise à Jour

Ce document est mis à jour :
- ✅ À chaque release (nouvelle version)
- ✅ À chaque changement de priorités
- ✅ Après feedback beta
- ✅ Lors des points produit (hebdomadaires pendant beta)

**Responsable** : Product Owner / Release Lead

---

**Maintenu par** : Claude Code (Release Lead)
**Dernière révision** : 2026-02-24
**Prochaine révision** : Après retours utilisateurs
