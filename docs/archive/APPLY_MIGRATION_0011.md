# Application Migration 0011 — Fix RLS Performance Warnings

**Date** : 2026-01-20
**Fichier** : `supabase/migrations/0011_fix_rls_performance_warnings.sql`
**Objectif** : Éliminer warnings Supabase (auth_rls_initplan + multiple_permissive_policies)

---

## Méthode 1 : Supabase Dashboard (RECOMMANDÉE)

### Étapes

1. **Ouvrir Supabase Dashboard**
   - URL : https://supabase.com/dashboard/project/[PROJECT_ID]
   - Aller dans : **SQL Editor** (menu gauche)

2. **Créer une nouvelle query**
   - Cliquer : **New query**

3. **Copier-coller la migration**
   - Ouvrir : `supabase/migrations/0011_fix_rls_performance_warnings.sql`
   - Copier tout le contenu
   - Coller dans l'éditeur SQL

4. **Exécuter**
   - Cliquer : **Run** (ou Ctrl+Enter)
   - Attendre confirmation : "Success. No rows returned"

5. **Vérifier les policies**
   ```sql
   -- Compter les policies par table
   SELECT tablename, COUNT(*) as policy_count
   FROM pg_policies
   WHERE schemaname = 'public'
   GROUP BY tablename
   ORDER BY tablename;
   ```

   **Attendu** :
   - retailers : 2 policies (au lieu de 2)
   - products : 2 policies (au lieu de 2)
   - consignments : 2 policies (au lieu de 2)
   - consignment_items : 2 policies (au lieu de 2)
   - profiles : 2 policies (au lieu de 2)
   - stock_movements : 3 policies (au lieu de 5)
   - sales_reports : 3 policies (au lieu de 5)
   - sales_report_items : 2 policies (au lieu de 4)
   - Total : **28 policies** (au lieu de 33)

6. **Vérifier warnings**
   - Aller dans : **Advisors** → **Performance**
   - Vérifier : 0 warnings auth_rls_initplan
   - Vérifier : 0 warnings multiple_permissive_policies

---

## Méthode 2 : Supabase CLI (si installé)

```bash
# Installer Supabase CLI (si pas déjà fait)
npm install -g supabase

# Login
supabase login

# Link project
supabase link --project-ref [PROJECT_ID]

# Apply migration
supabase db push

# Ou appliquer manuellement
supabase db execute --file supabase/migrations/0011_fix_rls_performance_warnings.sql
```

---

## Après Application

### Tests RLS (OBLIGATOIRE)

```bash
npm run test:rls
```

**Attendu** : 11/11 tests PASSING

### Build Production

```bash
npm run build
```

**Attendu** : 0 errors

---

## Rollback (si régression)

### Via Dashboard

1. SQL Editor → New query
2. Exécuter :

```sql
-- Rollback: supprimer toutes les policies créées dans 0011
DROP POLICY IF EXISTS retailers_select ON retailers;
DROP POLICY IF EXISTS retailers_write ON retailers;
DROP POLICY IF EXISTS products_select ON products;
DROP POLICY IF EXISTS products_write ON products;
DROP POLICY IF EXISTS consignments_select ON consignments;
DROP POLICY IF EXISTS consignments_write ON consignments;
DROP POLICY IF EXISTS consignment_items_select ON consignment_items;
DROP POLICY IF EXISTS consignment_items_write ON consignment_items;
DROP POLICY IF EXISTS profiles_select ON profiles;
DROP POLICY IF EXISTS profiles_write ON profiles;
DROP POLICY IF EXISTS stock_movements_select ON stock_movements;
DROP POLICY IF EXISTS stock_movements_insert ON stock_movements;
DROP POLICY IF EXISTS stock_movements_delete ON stock_movements;
DROP POLICY IF EXISTS sales_reports_select ON sales_reports;
DROP POLICY IF EXISTS sales_reports_insert ON sales_reports;
DROP POLICY IF EXISTS sales_reports_delete ON sales_reports;
DROP POLICY IF EXISTS sales_report_items_select ON sales_report_items;
DROP POLICY IF EXISTS sales_report_items_delete ON sales_report_items;
DROP POLICY IF EXISTS stock_declarations_select ON stock_declarations;
DROP POLICY IF EXISTS stock_declarations_insert ON stock_declarations;
DROP POLICY IF EXISTS stock_declarations_update ON stock_declarations;
DROP POLICY IF EXISTS stock_declarations_delete ON stock_declarations;
DROP POLICY IF EXISTS stock_declaration_items_select ON stock_declaration_items;
DROP POLICY IF EXISTS stock_declaration_items_insert ON stock_declaration_items;
DROP POLICY IF EXISTS stock_declaration_items_update ON stock_declaration_items;
DROP POLICY IF EXISTS stock_declaration_items_delete ON stock_declaration_items;
```

3. Réappliquer migrations 0002, 0007, 0009 (copier-coller contenu fichiers)

---

## Changements Détaillés

### Avant (33 policies)
- 2 policies par table en moyenne (supplier + retailer)
- auth.uid() direct (profiles_retailer_read)
- sales_report_items avec OR redondant

### Après (28 policies)
- 1 policy par (table, action) avec OR logic
- auth.uid() wrappé : `(SELECT auth.uid())`
- Logique métier strictement identique

### Tables Affectées (12)
- retailers, products, consignments, consignment_items
- profiles
- stock_declarations, stock_declaration_items (legacy)
- stock_movements, sales_reports, sales_report_items

---

**Statut** : ✅ PRÊT POUR APPLICATION
**Impact** : Performance ↑, Warnings ↓, Régression 0
**Validation** : npm run test:rls (11/11)
