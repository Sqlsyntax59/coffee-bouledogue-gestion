# Ledger System - Guide de Test

## Prérequis

1. **Appliquer les migrations** (IMPORTANT - À faire en premier)
   - Ouvrir Supabase SQL Editor: https://supabase.com/dashboard/project/mxurtekutgnagwlmrgqv/sql/new
   - Copier et exécuter `supabase/migrations/0006_ledger_system.sql`
   - Copier et exécuter `supabase/migrations/0007_ledger_rls.sql`

2. **Serveur Next.js**
   ```bash
   npm run dev
   ```
   Accès: http://localhost:3001

3. **Comptes de test**
   - Supplier: `supplier@test.local` / `<mot de passe de test>`
   - Retailer A: `retailerA@test.local` / `<mot de passe de test>`
   - Retailer B: `retailerB@test.local` / `<mot de passe de test>`

## Workflow de Test Complet

### Phase 1: Supplier - Créer et Poster une Livraison

1. **Login Supplier**
   - Se connecter avec `supplier@test.local`
   - Aller sur `/supplier/consignments`

2. **Créer une livraison DRAFT**
   - Sélectionner "Retailer A"
   - Date: aujourd'hui
   - Ajouter produits:
     - CBD-FLOWER: 100 unités
     - CBD-RESIN: 50 unités
   - Note: "Test consignment"
   - **Cliquer "Créer la livraison"**
   - → Statut: DRAFT (pas encore dans le stock)

3. **Poster la livraison** (créer mouvements ledger)
   - Via SQL Editor Supabase ou via un futur bouton UI:
   ```sql
   -- Récupérer l'ID de la dernière livraison
   SELECT id, status FROM consignments WHERE retailer_id = (
     SELECT id FROM retailers WHERE name = 'Retailer A'
   ) ORDER BY created_at DESC LIMIT 1;

   -- Poster la livraison (remplacer {CONSIGNMENT_ID})
   SELECT post_consignment('{CONSIGNMENT_ID}');
   ```
   - → Statut: POSTED
   - → Mouvements créés dans stock_movements (CONSIGNMENT_POSTED)

4. **Vérifier le stock**
   - Aller sur `/supplier/stocks`
   - Cliquer sur "Retailer A"
   - Vérifier: CBD-FLOWER = 100, CBD-RESIN = 50

### Phase 2: Retailer - Déclarer des Ventes

1. **Login Retailer A**
   - Se connecter avec `retailerA@test.local`
   - Aller sur `/retailer/stock`
   - Vérifier stock actuel

2. **Déclarer ventes hebdomadaires**
   - Aller sur `/retailer/sales-report`
   - Période: dernière semaine (ou personnaliser)
   - Saisir ventes:
     - CBD-FLOWER: 40 vendus
     - CBD-RESIN: 20 vendus
   - Note: "Semaine test"
   - **Cliquer "Enregistrer les ventes"**
   - → Mouvements créés (SALE avec qty_delta négatif)
   - → Stock mis à jour automatiquement

3. **Vérifier nouveau stock**
   - Retourner sur `/retailer/stock`
   - Vérifier: CBD-FLOWER = 60 (100-40), CBD-RESIN = 30 (50-20)

### Phase 3: Retailer - Ajustement (Casse)

1. **Déclarer casse**
   - Aller sur `/retailer/adjustments`
   - Produit: CBD-FLOWER
   - Ajustement: **-5** (casse de 5 unités)
   - Raison: "Casse lors du transport"
   - **Cliquer "Enregistrer l'ajustement"**
   - → Mouvement ADJUSTMENT créé
   - → Stock: CBD-FLOWER = 55 (60-5)

2. **Vérifier ledger**
   - Aller sur `/retailer/ledger`
   - Filtrer sur la période
   - Voir tous les mouvements:
     - CONSIGNMENT_POSTED: +100, +50
     - SALE: -40, -20
     - ADJUSTMENT: -5

### Phase 4: Supplier - Export CSV Ledger

1. **Login Supplier**
   - Se connecter avec `supplier@test.local`
   - Aller sur `/supplier/export`

2. **Exporter le relevé**
   - Sélectionner "Retailer A"
   - Période: mois en cours (YYYY-MM)
   - **Cliquer "Télécharger CSV"**
   - → Fichier CSV téléchargé avec colonnes:
     - sku, name
     - delivered_in_period (100, 50)
     - sold_in_period (40, 20)
     - adjustments_in_period (-5, 0)
     - net_delta_in_period (55, 30)
     - stock_end_period (55, 30)

### Phase 5: Tests RLS (Sécurité)

1. **Retailer B ne voit pas Retailer A**
   - Login avec `retailerB@test.local`
   - Aller sur `/retailer/stock` → Ne voit que ses propres produits
   - Aller sur `/retailer/ledger` → Ne voit que ses mouvements

2. **Retailer ne peut pas créer sales_report pour autre retailer**
   - Via SQL Editor, tenter (en tant que retailerA):
   ```sql
   -- Devrait lever EXCEPTION "Access denied"
   SELECT create_sales_report(
     '{RETAILER_B_ID}',
     '2025-01-01',
     '2025-01-07',
     'Test hack',
     '[{"product_id": "{PRODUCT_ID}", "qty_sold": 10}]'::jsonb
   );
   ```
   - → Exception: "Access denied: cannot create sales report for other retailer"

3. **Stock négatif refusé**
   - Login Retailer A
   - Tenter vente de 1000 unités (plus que stock disponible)
   - → Exception: "Insufficient stock for product"

## Résultats Attendus

✅ **Ledger = Source de Vérité**
- Tous les mouvements sont tracés dans stock_movements
- Stock actuel = SUM(qty_delta) par retailer + product

✅ **RLS Isolation**
- Retailer A ≠ Retailer B (isolation totale)
- Supplier voit tout

✅ **Anti Stock Négatif**
- Ventes refusées si stock insuffisant
- Ajustements négatifs refusés si résultat < 0

✅ **Export CSV Ledger-Based**
- Colonnes détaillées (livré, vendu, ajustements, delta, stock final)
- Source: ledger uniquement (pas stock_declarations)

✅ **Workflow Consignment**
- DRAFT → POSTED (crée mouvements) → CANCELLED (reverse mouvements)

## Commandes SQL Utiles

### Voir tous les mouvements d'un retailer
```sql
SELECT
  sm.created_at,
  p.sku,
  p.name,
  sm.qty_delta,
  sm.movement_type,
  sm.note
FROM stock_movements sm
JOIN products p ON p.id = sm.product_id
JOIN retailers r ON r.id = sm.retailer_id
WHERE r.name = 'Retailer A'
ORDER BY sm.created_at DESC;
```

### Voir stock actuel par retailer
```sql
SELECT
  r.name AS retailer,
  p.sku,
  p.name AS product,
  cs.qty_on_hand
FROM vw_current_stock cs
JOIN retailers r ON r.id = cs.retailer_id
JOIN products p ON p.id = cs.product_id
ORDER BY r.name, p.sku;
```

### Annuler une livraison
```sql
SELECT cancel_consignment(
  '{CONSIGNMENT_ID}',
  'Livraison erronée - annulation test'
);
```

## Notes Importantes

1. **stock_declarations devient LEGACY**
   - La page `/retailer` (déclaration mensuelle) affiche un warning "Audit Snapshot"
   - Le stock réel est géré via ledger uniquement

2. **Performance**
   - Index créés sur stock_movements (retailer_id, product_id, created_at)
   - View vw_current_stock pour accès rapide au stock actuel

3. **Workflow Recommandé Production**
   - Supplier: créer consignment DRAFT → poster via UI (bouton à ajouter)
   - Retailer: saisie ventes hebdomadaire (<2 min) via `/retailer/sales-report`
   - Retailer: ajustements ponctuels (casse/perte) via `/retailer/adjustments`
   - Supplier: export CSV mensuel via `/supplier/export` (ledger-based)
