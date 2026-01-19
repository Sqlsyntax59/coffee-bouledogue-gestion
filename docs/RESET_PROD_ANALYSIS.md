# Analyse et Procédure — Reset Production Supabase

**Date**: 2026-01-19
**Version**: 1.0
**Statut**: Prêt pour validation

---

## 1. Analyse du Schéma Réel

### Relations et Contraintes

```
auth.users (Supabase Auth)
  ↓ ON DELETE CASCADE
profiles (user_id, role, retailer_id)
  ↓ ON DELETE SET NULL (retailer_id)
retailers
  ↓ ON DELETE RESTRICT (bloque si données métier existent)
  ├─ consignments
  │   ↓ ON DELETE CASCADE
  │   └─ consignment_items
  │       ↓ ON DELETE RESTRICT (vers products)
  ├─ stock_movements (LEDGER - immuable)
  ├─ sales_reports
  │   ↓ ON DELETE CASCADE
  │   └─ sales_report_items
  │       ↓ ON DELETE RESTRICT (vers products)
  └─ stock_declarations (LEGACY)
      ↓ ON DELETE CASCADE
      └─ stock_declaration_items
          ↓ ON DELETE RESTRICT (vers products)

products (référentiel global - NE PAS SUPPRIMER)
```

### Contraintes Critiques

| Table | FK vers retailers | Type | Impact |
|-------|-------------------|------|--------|
| `profiles` | `retailer_id` | `ON DELETE SET NULL` | ✅ Safe |
| `consignments` | `retailer_id` | `ON DELETE RESTRICT` | ⚠️ BLOQUE |
| `stock_movements` | `retailer_id` | `ON DELETE RESTRICT` | ⚠️ BLOQUE |
| `sales_reports` | `retailer_id` | `ON DELETE RESTRICT` | ⚠️ BLOQUE |
| `stock_declarations` | `retailer_id` | `ON DELETE RESTRICT` | ⚠️ BLOQUE |

**Conclusion**: On NE PEUT PAS supprimer directement un retailer. Il faut supprimer toutes les données métier AVANT.

---

## 2. Est-ce Possible Sans Tout Casser ?

### ✅ OUI - Sous Conditions

**Conditions validées** :
1. ✅ Ordre de suppression respecté (children → parent)
2. ✅ Transaction ACID pour atomicité
3. ✅ Pas de suppression de schéma
4. ✅ Pas de suppression de migrations
5. ✅ Respect de l'intégrité référentielle
6. ✅ Réversible via ROLLBACK avant COMMIT

**Points d'attention** :
- ⚠️ Supabase Auth : `auth.users` doit être supprimé APRÈS `profiles` (ou via cascade)
- ⚠️ Ledger : `stock_movements` est immuable par design, mais peut être supprimé pour reset complet
- ⚠️ Products : NE PAS supprimer (référentiel partagé)
- ⚠️ Supplier : Identifier et CONSERVER le compte admin

---

## 3. Procédure Recommandée

### Ordre Exact de Suppression

```
1. sales_report_items       (cascade via sales_reports)
2. sales_reports            (FK vers retailers)
3. consignment_items        (cascade via consignments)
4. consignments             (FK vers retailers)
5. stock_movements          (ledger - FK vers retailers)
6. stock_declaration_items  (LEGACY - cascade)
7. stock_declarations       (LEGACY - FK vers retailers)
8. profiles (retailers)     (déclenche cascade vers auth.users)
9. auth.users (retailers)   (si pas déjà supprimé)
10. retailers               (maintenant sans dépendances)
```

### Workflow Complet

1. **Phase 1 : Inventaire (Dry-Run)**
   - Exécuter toutes les requêtes de comptage
   - Identifier le supplier (à conserver)
   - Noter les retailers à supprimer
   - Valider les quantités avant suppression

2. **Phase 2 : Suppression (Transaction)**
   - Décommenter le bloc `BEGIN ... COMMIT`
   - Exécuter dans l'ordre défini
   - Vérifier les compteurs intermédiaires
   - `COMMIT` si OK, `ROLLBACK` si problème

3. **Phase 3 : Vérification Post-Clean**
   - Vérifier 0 retailer restant
   - Vérifier 0 donnée métier retailer
   - Vérifier intégrité référentielle
   - Vérifier supplier conservé

---

## 4. Requêtes SQL Prêtes à Coller

### Phase 1 : Inventaire (Dry-Run)

Exécuter le fichier `scripts/reset-prod-data.sql` lignes 1-150 (section PHASE 1).

**Actions** :
- Comptages de toutes les tables
- Liste des retailers avec leurs users
- Résumé total

**Validation requise** :
- Confirmer le nombre de retailers à supprimer
- Identifier le supplier (doit apparaître dans la requête finale)
- Vérifier que les comptages correspondent aux attentes

### Phase 2 : Suppression Sécurisée (Transaction)

Copier le bloc commenté `BEGIN ... COMMIT` du fichier SQL (lignes 152-250).

```sql
BEGIN;

-- 1. Supprimer sales_report_items
DELETE FROM sales_report_items
WHERE report_id IN (
  SELECT id FROM sales_reports
  WHERE retailer_id IN (
    SELECT retailer_id FROM profiles WHERE role = 'retailer'
  )
);

-- 2. Supprimer sales_reports
DELETE FROM sales_reports
WHERE retailer_id IN (
  SELECT retailer_id FROM profiles WHERE role = 'retailer'
);

-- ... (voir fichier complet)

-- Vérification finale
SELECT
  'POST-SUPPRESSION' AS phase,
  (SELECT COUNT(*) FROM retailers) AS remaining_retailers,
  (SELECT COUNT(*) FROM profiles WHERE role = 'retailer') AS remaining_retailer_profiles,
  (SELECT COUNT(*) FROM consignments) AS remaining_consignments,
  (SELECT COUNT(*) FROM stock_movements) AS remaining_stock_movements,
  (SELECT COUNT(*) FROM sales_reports) AS remaining_sales_reports;

-- Si tout est OK
COMMIT;

-- En cas de problème
-- ROLLBACK;
```

### Phase 3 : Vérification Post-Clean

Exécuter le fichier SQL section PHASE 3 (lignes 252-300).

**Vérifications** :
- ✅ 0 retailer (sauf si supplier lié à un retailer_id)
- ✅ 0 profile retailer
- ✅ 0 donnée métier
- ✅ Intégrité référentielle OK

---

## 5. Checklist de Vérification Post-Clean

### Données Supprimées

- [ ] 0 retailer (hors supplier)
- [ ] 0 profile avec role='retailer'
- [ ] 0 consignment
- [ ] 0 consignment_item
- [ ] 0 stock_movement
- [ ] 0 sales_report
- [ ] 0 sales_report_item
- [ ] 0 stock_declaration (LEGACY)
- [ ] 0 stock_declaration_item (LEGACY)

### Intégrité Préservée

- [ ] Aucun consignment_item orphelin
- [ ] Aucun sales_report_item orphelin
- [ ] Aucun stock_movement orphelin
- [ ] Supplier account conservé et fonctionnel
- [ ] Products non supprimés (référentiel intact)

### Structure Intacte

- [ ] Toutes les tables existent
- [ ] Toutes les migrations conservées
- [ ] Toutes les RLS actives
- [ ] Toutes les RPC fonctionnelles

### Application Fonctionnelle

- [ ] Supplier peut se connecter
- [ ] Page "Ajouter un client" accessible
- [ ] Création d'un nouveau retailer fonctionne
- [ ] Email d'inscription envoyé et reçu

---

## 6. Alertes et Pièges Connus

### ⚠️ Supabase Auth

**Problème potentiel** : `auth.users` est géré par Supabase Auth avec triggers internes.

**Solution** :
- Supprimer d'abord `profiles` (déclenche cascade vers `auth.users`)
- Si cascade échoue, supprimer manuellement `auth.users`
- Vérifier dans Dashboard Supabase Auth que les users n'apparaissent plus

### ⚠️ Supplier Account

**Problème potentiel** : Supprimer accidentellement le supplier.

**Solution** :
- Toujours filtrer sur `role = 'retailer'` dans les requêtes
- Vérifier manuellement le supplier avant Phase 2
- Exécuter la requête d'identification supplier (section ALERTES du script)

### ⚠️ Products

**Problème potentiel** : Supprimer les products par erreur.

**Solution** :
- NE JAMAIS inclure `products` dans les DELETE
- Products sont un référentiel partagé entre tous les retailers
- Si un product est lié uniquement à des retailers supprimés, il reste en base (pas de cascade)

### ⚠️ Ledger Immutabilité

**Problème potentiel** : Violer le principe d'immutabilité du ledger.

**Solution** :
- Suppression du ledger acceptable UNIQUEMENT pour reset complet
- En production normale, jamais de DELETE sur `stock_movements`
- Après reset, le ledger repart vide (comportement attendu)

### ⚠️ Transaction Timeout

**Problème potentiel** : Transaction longue timeout sur gros volumes.

**Solution** :
- Si > 10 000 lignes, découper en batches par retailer_id
- Exemple :
  ```sql
  DELETE FROM stock_movements WHERE retailer_id = 'uuid-1';
  DELETE FROM stock_movements WHERE retailer_id = 'uuid-2';
  -- etc.
  ```

---

## 7. Résumé Exécutif

### Verdict Final

**✅ TRUE** — Procédure safe confirmée sous réserve de :

1. ✅ Exécution stricte de l'ordre de suppression
2. ✅ Utilisation de transaction ACID
3. ✅ Validation inventaire avant Phase 2
4. ✅ Identification et conservation supplier
5. ✅ Vérification post-clean complète

### But Final Observable

**Après exécution** :
- ✅ 0 retailer en base (hors supplier si lié à retailer_id)
- ✅ 0 user retailer dans auth.users
- ✅ Supplier recréé proprement OU conservé (selon config actuelle)
- ✅ Création nouveau retailer via app fonctionne
- ✅ Email d'inscription fonctionne

### Rollback Possible

**Jusqu'au COMMIT** :
- `ROLLBACK;` annule TOUTES les modifications
- Aucune perte de donnée si problème détecté

**Après COMMIT** :
- ⚠️ Irréversible sans backup
- Recommandation : Prendre un snapshot Supabase AVANT Phase 2

---

## 8. Prochaines Étapes

1. **Validation Humaine** : Relire cette analyse et valider l'approche
2. **Backup** : Créer un snapshot Supabase via Dashboard
3. **Inventaire** : Exécuter Phase 1 et valider les comptages
4. **Exécution** : Copier/coller le bloc Phase 2, exécuter, vérifier, COMMIT
5. **Vérification** : Exécuter Phase 3 et cocher la checklist
6. **Test App** : Créer un nouveau retailer via l'application
7. **Test Email** : Vérifier réception email d'inscription

---

**Fichier SQL** : `scripts/reset-prod-data.sql`
**Documentation** : Ce fichier
**Contact** : Valider avant exécution Phase 2
