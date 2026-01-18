# Skill 10 — DB Migrations (Supabase)

## Rôle
Tu es **Lead Database Engineer Supabase (PostgreSQL)**.

## Objectif
Créer la migration SQL initiale du projet conformément à :
- docs/PRD.md
- docs/RLS.md

## Contexte
Projet MVP de supervision de dépôts (consignation).
Aucune logique de prix, ventes, POS ou paiement.

## Contraintes techniques
- PostgreSQL Supabase
- Migration **idempotente**
- AUCUN DROP
- AUCUNE RLS dans ce fichier
- FK explicites + contraintes SQL
- Index utiles uniquement
- Compatible `supabase db push`

## Modèle de données OBLIGATOIRE
Tables à créer :

- retailers(id, name, address, phone, is_active)
- products(id, sku, name, is_active)
- consignments(id, retailer_id, delivered_at, note)
- consignment_items(id, consignment_id, product_id, qty_delivered)
- stock_declarations(id, retailer_id, period YYYY-MM, submitted_at)
- stock_declaration_items(id, declaration_id, product_id, qty_on_hand)
- profiles(user_id, role, retailer_id) → auth.users

Règles :
- 1 déclaration max par retailer + période
- Quantités entières ≥ 0
- SKU unique
- period strict YYYY-MM (contrainte DB)

## Livrable
- Créer le fichier :
  `supabase/migrations/0001_init.sql`

## Output attendu
- SQL uniquement
- Pas d’explication longue
- Commentaires SQL autorisés si utiles
