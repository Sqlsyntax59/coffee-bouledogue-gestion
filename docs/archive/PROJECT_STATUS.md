# État du Projet — Gestion Stock Consignation

**Date** : 2026-01-18
**Version** : MVP Ledger System 1.0
**Statut** : ✅ Opérationnel (98% complet)

---

## 🎯 Objectif Atteint

Système complet de gestion de stock en consignation avec **ledger system** comme source unique de vérité.

### Fonctionnalités Principales

#### ✅ Backend Supabase
- **8 migrations** appliquées et fonctionnelles
- **Ledger system** (stock_movements) comme single source of truth
- **RLS** strict : isolation parfaite supplier/retailer
- **Anti-negative stock** : validation atomique via RAISE EXCEPTION
- **5 RPC sécurisés** (SECURITY DEFINER + VOLATILE)
  - post_consignment(uuid)
  - cancel_consignment(uuid, text)
  - create_sales_report(uuid, date, date, text, jsonb)
  - create_adjustment(uuid, uuid, int, text)
  - ledger_statement_lines(uuid, text)

#### ✅ Frontend Next.js
- **15 pages** fonctionnelles
- Build production : ✅ PASS
- Tests E2E : ✅ 11/11 PASS

**Pages Supplier :**
1. `/supplier` - Dashboard
2. `/supplier/products` - Gestion produits
3. `/supplier/consignments` - Création consignations
4. `/supplier/stocks` - Vue d'ensemble stocks par retailer
5. `/supplier/stocks/[retailerId]` - Détail stock d'un retailer
6. `/supplier/stocks/[retailerId]/ledger` - Ledger détaillé
7. `/supplier/export` - Export CSV (ledger-based)

**Pages Retailer :**
1. `/retailer` - Déclaration mensuelle (LEGACY/AUDIT)
2. `/retailer/stock` - Vue stock actuel (ledger)
3. `/retailer/sales-report` - Déclaration ventes hebdo (<2min)
4. `/retailer/adjustments` - Ajustements stock
5. `/retailer/ledger` - Vue ledger personnel

**Pages Communes :**
1. `/` - Landing page
2. `/login` - Authentification

---

## 🧪 Tests

### Tests E2E (11/11 ✅)
Fichier : `scripts/test-ledger-workflow.ts`

1. ✅ Get References
2. ✅ Supplier Creates Consignment DRAFT
3. ✅ Supplier Posts Consignment
4. ✅ Verify Stock After Post
5. ✅ Retailer Declares Sales
6. ✅ Verify Stock After Sales
7. ✅ Retailer Creates Adjustment
8. ✅ Verify Final Stock
9. ✅ Supplier Exports CSV
10. ✅ Test RLS (Retailer B Cannot See Retailer A)
11. ✅ Test Negative Stock Prevention

**Commande :**
```bash
npm run test:ledger-workflow
```

---

## 📊 Architecture

### Ledger System
```
stock_movements (ledger - append-only)
├── CONSIGNMENT_POSTED (+qty)
├── SALE (-qty)
├── ADJUSTMENT (±qty)
└── CONSIGNMENT_CANCELLED (-qty)

vw_current_stock = SUM(qty_delta) GROUP BY retailer_id, product_id
```

### Workflow Consignation
```
DRAFT → (post_consignment) → POSTED → (cancel_consignment) → CANCELLED
```

### Sécurité RLS
- Supplier : accès total (is_supplier() = true)
- Retailer : accès limité à son retailer_id (my_retailer_id())
- RPC functions : SECURITY DEFINER avec vérification autorisation interne

---

## 📝 Migrations

| Migration | Description | Statut |
|-----------|-------------|--------|
| 0001 | Schema initial | ✅ |
| 0002 | Helpers RLS | ✅ |
| 0003 | RLS policies | ✅ |
| 0004 | Fix RLS VOLATILE | ✅ |
| 0005 | Fix RPC security | ✅ |
| 0006 | Ledger system core | ✅ |
| 0007 | Ledger RLS | ✅ |
| 0008 | Fix SQL ambiguity | ✅ |

---

## 🚀 Commits Récents

```
93c8075 fix: build errors - exclude scripts from tsconfig + type assertion
85d9f08 fix: tests RLS et anti-negative stock - 11/11 passés
7723b64 fix: import Link manquant dans retailer page
9a3079e feat: Système Ledger complet + RPC sécurisés
7116251 feat: MVP complet gestion stock consignation
```

---

## ✅ Checklist Complétée

### Backend
- [x] Tables ledger (stock_movements, sales_reports, etc.)
- [x] Vue vw_current_stock
- [x] 5 RPC sécurisés avec guards
- [x] RLS strict sur toutes les tables
- [x] Anti-negative stock validation
- [x] Workflow consignment (DRAFT/POSTED/CANCELLED)

### Frontend
- [x] AuthGuard avec redirection par rôle
- [x] Pages supplier (7 pages)
- [x] Pages retailer (5 pages)
- [x] Forms validation
- [x] Loading states
- [x] Error handling
- [x] Warning audit sur page legacy

### Tests
- [x] Script E2E complet (11 tests)
- [x] Test RLS isolation
- [x] Test anti-negative stock
- [x] Cleanup scripts

### Build
- [x] Production build : PASS
- [x] Type checking : PASS
- [x] Linting : PASS

---

## 🔧 Améliorations Possibles (Optionnel)

### Priorité 1 (UX)
- [ ] Boutons UI pour post/cancel consignment (actuellement SQL uniquement)
- [ ] Confirmation dialogs pour actions critiques
- [ ] Feedback toast amélioré (durée, style)

### Priorité 2 (Dashboard)
- [ ] Graphiques évolution stock
- [ ] Alertes stock bas
- [ ] Historique consignations
- [ ] Stats ventes par période

### Priorité 3 (Export)
- [ ] Export multi-retailer (supplier)
- [ ] Export ledger complet
- [ ] Formats supplémentaires (PDF, XLSX)

### Priorité 4 (Mobile)
- [ ] PWA configuration
- [ ] Offline mode
- [ ] Touch gestures

### Priorité 5 (Tests)
- [ ] Tests frontend E2E (Playwright/Cypress)
- [ ] Tests unitaires components
- [ ] Tests API integration

---

## 🎓 Documentation Existante

- `docs/PRD.md` - Product Requirements Document
- `RLS.md` - Politique Row Level Security
- `checklists/DoD_MVP.md` - Definition of Done
- `scripts/test-ledger-workflow.ts` - Tests E2E commentés
- `supabase/migrations/*.sql` - Migrations avec commentaires

---

## 🔐 Variables d'Environnement Requises

Fichier `.env.local` :
```env
NEXT_PUBLIC_SUPABASE_URL=https://[project-ref].supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=[anon-key]
SUPABASE_SERVICE_ROLE_KEY=[service-role-key]
```

---

## 🏃 Commandes Utiles

### Développement
```bash
npm run dev              # Démarre le serveur dev (port 3001)
npm run build            # Build production
npm run start            # Démarre le serveur production
```

### Tests
```bash
npm run test:ledger-workflow  # Tests E2E complets
npm run seed                  # Crée données de test
npm run cleanup               # Nettoie données de test
```

### Scripts Migrations
```bash
npx tsx scripts/apply-ledger-migrations-manual.ts
npx tsx scripts/check-migrations.ts
```

---

## 📌 Notes Importantes

### Utilisateurs de Test
```
Supplier:
  email: supplier@test.local
  password: <mot de passe de test>
Retailer A:
  email: retailerA@test.local
  password: <mot de passe de test>
Retailer B:
  email: retailerB@test.local
  password: <mot de passe de test>
```

### Workflow Typique
1. **Supplier** crée consignment (DRAFT)
2. **Supplier** poste consignment → stock apparaît chez retailer
3. **Retailer** déclare ventes hebdo via sales-report
4. **Retailer** crée ajustements si besoin (casse, vol, etc.)
5. **Supplier** exporte CSV ledger pour facturation

### Rappel Stock Declarations
La table `stock_declarations` est maintenant **LEGACY/AUDIT uniquement**.
Le stock réel est géré via le ledger (`stock_movements`).
Un warning est affiché sur `/retailer` pour informer l'utilisateur.

---

## 🎉 Conclusion

**Le MVP est fonctionnel et prêt pour des tests utilisateurs réels.**

Toutes les fonctionnalités critiques sont implémentées :
- ✅ Ledger system comme source de vérité
- ✅ Sécurité RLS stricte
- ✅ Validation anti-negative stock
- ✅ Interface intuitive supplier + retailer
- ✅ Export CSV ledger-based
- ✅ Tests E2E complets

**Prochaine étape recommandée :**
Tests utilisateurs réels pour identifier les ajustements UX nécessaires avant production.
