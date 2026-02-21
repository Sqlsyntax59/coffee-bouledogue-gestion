# Checklist de Validation Beta

> Depot Supervision MVP — Vérification post-seed beta

## 1. Pré-requis

- [ ] `.env.local` configuré avec les clés Supabase (URL + service_role + anon)
- [ ] Serveur de développement démarré (`npm run dev` ou équivalent)
- [ ] Seed beta exécuté sans erreur (`scripts/seed-beta.ts` ou équivalent)
- [ ] Accès au Supabase SQL Editor ou `psql` disponible

## 2. Vérification des données de base

### Retailers

- [ ] 3 retailers créés : "Beta Retailer 1", "Beta Retailer 2", "Beta Retailer 3"
- [ ] Tous les retailers ont `is_active = true`

### Produits

- [ ] Produit `CBD-FLOWER` existant et actif
- [ ] Produit `CBD-RESIN` existant et actif

### Consignments

- [ ] 3 consignments en statut `POSTED` (1 par retailer)
- [ ] Chaque consignment a `posted_at` non null
- [ ] Chaque consignment contient 2 items : CBD-FLOWER qty=100, CBD-RESIN qty=100

### Stock Movements (ledger)

- [ ] 6 mouvements `CONSIGNMENT_POSTED` (2 produits x 3 retailers)
- [ ] 2 mouvements `SALE` pour R1 (CBD-FLOWER -20, CBD-RESIN -20)
- [ ] 2 mouvements `SALE` pour R2 (CBD-FLOWER -20, CBD-RESIN -20)
- [ ] 1 mouvement `ADJUSTMENT` pour R2 (CBD-FLOWER -5, casse)
- [ ] 0 mouvement pour R3 en dehors des consignments
- [ ] Aucun mouvement orphelin (source_id pointe vers un enregistrement existant)

## 3. Vérification stock (critique)

### Formule : delivered - sold +/- adjustments = stock_end

**R1 — Beta Retailer 1 :**

- [ ] CBD-FLOWER : 100 - 20 = **80**
- [ ] CBD-RESIN : 100 - 20 = **80**

**R2 — Beta Retailer 2 :**

- [ ] CBD-FLOWER : 100 - 20 - 5 = **75**
- [ ] CBD-RESIN : 100 - 20 = **80**

**R3 — Beta Retailer 3 :**

- [ ] CBD-FLOWER : 100 - 0 = **100**
- [ ] CBD-RESIN : 100 - 0 = **100**

### Invariants

- [ ] Stock >= 0 pour tous les couples (retailer, product)
- [ ] `vw_current_stock` correspond aux valeurs attendues ci-dessus
- [ ] SUM(qty_delta) par (retailer_id, product_id) = qty_on_hand dans `vw_current_stock`
- [ ] Pas de mouvement orphelin (chaque `source_id` a un enregistrement valide dans `source_table`)

## 4. Vérification cron reminder (M-1)

### Détection des rapports manquants

- [ ] R3 (Beta Retailer 3) est détecté comme "missing report" pour M-1
- [ ] R1 (Beta Retailer 1) n'est PAS dans les missing (a un sales_report M-1)
- [ ] R2 (Beta Retailer 2) n'est PAS dans les missing (a un sales_report M-1)

### reminder_logs après premier run

- [ ] 1 entrée dans `reminder_logs` pour R3, période M-1
- [ ] `reminder_type` = `MONTHLY_MISSING_REPORT`
- [ ] `status` = `SENT` (ou `DRY_RUN` selon le mode)

### Idempotence (second run)

- [ ] Second run du cron : 0 nouveau log inséré pour R3 (contrainte UNIQUE respectée)
- [ ] Pas de doublon dans `reminder_logs` pour (retailer_id, period, reminder_type)
- [ ] Le cron termine sans erreur même si les rappels existent déjà

## 5. Tests manuels UI (optionnel)

### Vue Supplier (admin)

- [ ] Login avec compte supplier
- [ ] Dashboard affiche les 3 retailers
- [ ] Stock affiché correspond aux valeurs attendues (section 3)
- [ ] Export/statement fonctionnel pour chaque retailer

### Vue Retailer

- [ ] Login avec compte retailer R1
- [ ] Stock affiché : CBD-FLOWER=80, CBD-RESIN=80
- [ ] Historique des mouvements visible (consignment + ventes)
- [ ] Login avec compte retailer R2
- [ ] Stock affiché : CBD-FLOWER=75, CBD-RESIN=80
- [ ] Ajustement (casse) visible dans l'historique

---

*Fichier généré pour la validation beta — Exécuter `scripts/verify-beta.sql` pour les vérifications automatisées.*
