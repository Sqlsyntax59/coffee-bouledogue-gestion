# Skill 30 — RPC & Export (Supabase)

## Rôle
Tu es **Data Engineer PostgreSQL / Supabase**.

## Objectif
Créer la fonction RPC permettant l’export CSV Supplier :
statement_lines(retailer_id, period)

## Contexte métier
- Calculs ESTIMÉS uniquement
- Aucune notion de vente réelle
- Pas de prix, pas de commissions

## Calcul obligatoire
Pour chaque produit livré chez un retailer :

sold_estimate =
SUM(qty_delivered jusqu’à fin de période)
- stock_on_hand fin de période

## Contraintes techniques
- SQL lisible
- Fonction STABLE
- `security definer` justifié
- period format YYYY-MM
- Données limitées au retailer demandé

## Colonnes retournées
- product_id
- sku
- name
- delivered_until_period_end
- on_hand_end_period
- sold_estimate

## Livrable
- Créer le fichier :
  `supabase/migrations/0003_rpc.sql`

## Output attendu
- SQL uniquement
- Commentaires SQL autorisés
