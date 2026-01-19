# RLS — Règles de sécurité Supabase
Version: 2.0
Statut: Source de vérité (Ledger System)
Dernière mise à jour: 2026-01-18

## Principes généraux
- RLS activée sur toutes les tables publiques
- Aucune logique de sécurité côté client
- Toute isolation repose sur RLS Postgres
- Jamais de bypass RLS via service-role côté client (sauf API routes admin)
- Système Ledger : single source of truth via `stock_movements`

## Rôles logiques
- **supplier** (admin) : accès total
- **retailer** : accès limité à ses propres données

Le mapping est assuré par la table:
```
profiles(user_id, role, retailer_id)
```

## Fonctions helper autorisées
- `is_supplier() -> boolean` (SECURITY DEFINER, search_path=public)
- `my_retailer_id() -> uuid` (SECURITY DEFINER, search_path=public)

## Matrice d'accès

### Table: retailers
| Rôle      | SELECT | INSERT | UPDATE | DELETE |
|-----------|--------|--------|--------|--------|
| Supplier  | YES    | YES    | YES    | YES    |
| Retailer  | OWN    | NO     | NO     | NO     |

### Table: products
| Rôle      | SELECT                              | INSERT | UPDATE | DELETE |
|-----------|-------------------------------------|--------|--------|--------|
| Supplier  | YES                                 | YES    | YES    | YES    |
| Retailer  | UNIQUEMENT produits livrés chez lui | NO     | NO     | NO     |

**Note**: Suppression produit protégée par logique métier (API admin vérifie références).

### Table: consignments
| Rôle      | SELECT | INSERT | UPDATE | DELETE |
|-----------|--------|--------|--------|--------|
| Supplier  | YES    | YES    | YES    | YES    |
| Retailer  | OWN    | NO     | NO     | NO     |

**Workflow**: DRAFT → POSTED (crée stock_movements) ou CANCELLED (reverse stock_movements si POSTED)

### Table: consignment_items
| Rôle      | SELECT | INSERT | UPDATE | DELETE |
|-----------|--------|--------|--------|--------|
| Supplier  | YES    | YES    | YES    | YES    |
| Retailer  | OWN    | NO     | NO     | NO     |

### Table: stock_movements (LEDGER - single source of truth)
| Rôle      | SELECT | INSERT | UPDATE | DELETE |
|-----------|--------|--------|--------|--------|
| Supplier  | YES    | NO*    | NO     | NO     |
| Retailer  | OWN    | NO*    | NO     | NO     |

**\*INSERT via RPC uniquement**: `post_consignment()`, `cancel_consignment()`, `create_sales_report()`, `create_adjustment()`

**Movement types**:
- `CONSIGNMENT_POSTED` (+qty)
- `CONSIGNMENT_CANCELLED` (-qty)
- `SALE` (-qty)
- `ADJUSTMENT` (+/- qty)

### Table: sales_reports
| Rôle      | SELECT | INSERT | UPDATE | DELETE |
|-----------|--------|--------|--------|--------|
| Supplier  | YES    | YES*   | NO     | YES    |
| Retailer  | OWN    | YES*   | NO     | OWN    |

**\*INSERT via RPC**: `create_sales_report()` (crée items + stock_movements atomiquement)

### Table: sales_report_items
| Rôle      | SELECT | INSERT | UPDATE | DELETE |
|-----------|--------|--------|--------|--------|
| Supplier  | YES    | NO*    | NO     | CASCADE|
| Retailer  | OWN    | NO*    | NO     | CASCADE|

**\*INSERT via RPC**: `create_sales_report()`
**DELETE CASCADE**: via parent sales_report

### Table: profiles
| Rôle      | SELECT               | INSERT | UPDATE | DELETE |
|-----------|----------------------|--------|--------|--------|
| Supplier  | YES                  | YES    | YES    | YES    |
| Retailer  | OWN (lecture seule)  | NO     | NO     | NO     |

### Table: stock_declarations (LEGACY)
⚠️ **DEPRECATED** — Remplacée par `sales_reports` + `stock_movements` ledger.
Conservée pour audit historique uniquement, RLS maintenue.

### Table: stock_declaration_items (LEGACY)
⚠️ **DEPRECATED** — Remplacée par `sales_report_items`.

## RPC Functions (SECURITY DEFINER)

### post_consignment(consignment_id UUID)
- **Auth**: Admin only
- **Effect**: DRAFT → POSTED, crée entries dans stock_movements
- **Idempotent**: si déjà POSTED, no-op

### cancel_consignment(consignment_id UUID, reason TEXT)
- **Auth**: Admin only
- **Effect**: → CANCELLED, reverse stock_movements si était POSTED

### create_sales_report(retailer_id, period_start, period_end, note, items JSONB)
- **Auth**: Admin (any retailer) ou Retailer (own only)
- **Effect**: Crée sales_report + items + stock_movements (SALE)
- **Validation**: Stock suffisant (anti-negative)
- **Constraint**: Une seule déclaration par (retailer_id, period_start, period_end)

### create_adjustment(retailer_id, product_id, qty_delta INTEGER, reason TEXT)
- **Auth**: Admin (any) ou Retailer (own)
- **Effect**: Crée stock_movement type ADJUSTMENT
- **Validation**: Anti-negative stock si qty_delta < 0

### ledger_statement_lines(retailer_id UUID, period TEXT)
- **Auth**: Admin (any) ou Retailer (own)
- **Returns**: Lignes d'export CSV par produit (delivered, sold, adjustments, stock_end)

## Contraintes spécifiques
- Un retailer ne peut jamais accéder à un autre retailer_id
- Un retailer ne voit que les produits livrés chez lui (via consignments)
- Anti-negative stock : validé dans RPC `create_sales_report()` et `create_adjustment()`
- Immutabilité ledger : pas d'UPDATE/DELETE direct sur stock_movements
- Toutes les policies doivent être testables via `scripts/rls-tests.ts`

## Tests RLS
Exécuter : `npm run test:rls`

Couverture :
- ✅ Isolation retailer (ne voit pas autres retailers)
- ✅ Supplier voit tout
- ✅ RPC anti-negative stock
- ✅ RPC authorization (retailer ne peut pas post/cancel consignments)
- ✅ Ledger integrity (stock = SUM(qty_delta))
