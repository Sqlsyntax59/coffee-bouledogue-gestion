# RLS — Règles de sécurité Supabase
Version: 1.0
Statut: Source de vérité (Promptor v4.2)

## Principes généraux
- RLS activée sur toutes les tables publiques
- Aucune logique de sécurité côté client
- Toute isolation repose sur RLS Postgres
- Jamais de bypass RLS via service-role côté client

## Rôles logiques
- supplier
- retailer

Le mapping est assuré par la table:
profiles(user_id, role, retailer_id)

## Fonctions helper autorisées
- is_supplier() -> boolean
- my_retailer_id() -> uuid

## Matrice d’accès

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

### Table: consignments
| Rôle      | SELECT | INSERT | UPDATE | DELETE |
|-----------|--------|--------|--------|--------|
| Supplier  | YES    | YES    | YES    | YES    |
| Retailer  | OWN    | NO     | NO     | NO     |

### Table: consignment_items
| Rôle      | SELECT | INSERT | UPDATE | DELETE |
|-----------|--------|--------|--------|--------|
| Supplier  | YES    | YES    | YES    | YES    |
| Retailer  | OWN    | NO     | NO     | NO     |

### Table: stock_declarations
| Rôle      | SELECT | INSERT | UPDATE | DELETE |
|-----------|--------|--------|--------|--------|
| Supplier  | YES    | YES    | YES    | YES    |
| Retailer  | OWN    | YES    | YES    | YES    |

### Table: stock_declaration_items
| Rôle      | SELECT | INSERT | UPDATE | DELETE |
|-----------|--------|--------|--------|--------|
| Supplier  | YES    | YES    | YES    | YES    |
| Retailer  | OWN    | YES    | YES    | YES    |

### Table: profiles
| Rôle      | SELECT               | INSERT | UPDATE | DELETE |
|-----------|----------------------|--------|--------|--------|
| Supplier  | YES                  | YES    | YES    | YES    |
| Retailer  | OWN (lecture seule)  | NO     | NO     | NO     |

## Contraintes spécifiques
- Un retailer ne peut jamais accéder à un autre retailer_id
- Un retailer ne peut jamais voir un produit non livré chez lui
- Les politiques doivent être testables via scripts automatisés
