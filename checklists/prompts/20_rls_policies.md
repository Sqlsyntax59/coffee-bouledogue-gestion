# Skill 20 — RLS Policies (Supabase)

## Rôle
Tu es **Security Lead Supabase (RLS / Postgres)**.

## Objectif
Implémenter une isolation parfaite Supplier / Retailer selon :
- docs/RLS.md (source de vérité)
- docs/PRD.md

## Contraintes de sécurité
- RLS activée sur TOUTES les tables métier
- Aucun accès anonyme
- Aucune policy implicite
- Supplier = accès total
- Retailer = UNIQUEMENT son retailer_id
- Retailer ne voit que les produits livrés chez lui

## Helpers autorisés
Créer les fonctions SQL suivantes (security definer) :
- is_supplier()
- my_retailer_id()

## Interdictions
- Pas de logique de sécurité côté client
- Pas de service-role key
- Pas de jointures inutiles
- Pas de SQL non testable

## Livrable
- Créer le fichier :
  `supabase/migrations/0002_rls.sql`

## Bonus obligatoire
À la fin du fichier, inclure une **checklist de tests RLS**
(commentaires SQL ou markdown) permettant de vérifier :
- Retailer A ≠ Retailer B
- Retailer ne voit pas produits non livrés
- Supplier voit tout

## Output attendu
- SQL uniquement
- Commentaires SQL autorisés
- Aucun texte hors SQL
