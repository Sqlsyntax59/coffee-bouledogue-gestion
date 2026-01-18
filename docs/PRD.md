# PRD — Depot Supervision MVP
Version: 1.0
Statut: Source de vérité (Promptor v4.2)

## Objectif produit
Construire un MVP SaaS de supervision de dépôts (consignation) pour un fournisseur CBD
déposant des produits chez des buralistes.

Le produit permet :
- au fournisseur (Supplier) de suivre les dépôts et les stocks estimés,
- aux buralistes (Retailers) de déclarer leur stock restant mensuel.

## Hors scope explicite
- PAS de POS
- PAS de ventes unitaires
- PAS de prix
- PAS de commissions
- PAS de paiement
- PAS de calcul comptable ou fiscal

## Rôles
### Supplier
- 1 seul compte (owner du système)
- Accès total à toutes les données
- Interface console (desktop prioritaire)

### Retailer
- 1 boutique = 1 compte
- Login email + mot de passe
- Interface mobile-first, usage très simple

## Parcours fonctionnels

### Parcours Retailer
1. Login (email + mot de passe)
2. Accès à un écran unique “Déclaration mensuelle”
3. Sélection de la période (YYYY-MM, par défaut mois courant)
4. Affichage de la liste des produits livrés à ce retailer
5. Saisie du stock restant par produit (quantité entière ≥ 0)
6. Validation de la déclaration
7. Une seule déclaration possible par période

Aucune autre fonctionnalité visible.

### Parcours Supplier
1. Dashboard
   - Liste des retailers
   - Dernière période déclarée
   - Alerte “non déclaré” si période manquante
   - Stock total estimé (agrégé)
2. Gestion des produits (CRUD)
   - SKU
   - Nom
   - Actif / inactif
3. Gestion des consignments (dépôts)
   - Création d’un dépôt par retailer
   - Date de livraison
   - Lignes produits + quantités livrées
4. Export CSV
   - Par retailer
   - Par période (YYYY-MM)
   - Données estimées (non contractuelles)

## Données métier
- Les quantités sont toujours des entiers ≥ 0
- Une déclaration mensuelle écrase la précédente (UPSERT)
- Les calculs sont des estimations

## Calcul “sold_estimate”
Pour un produit donné et une période donnée :

sold_estimate =
total_delivered_until_period_end
- stock_on_hand_end_period

Affichage toujours marqué comme “estimé”.

## Critères d’acceptation (fonctionnels)
- Un retailer ne peut déclarer que ses propres stocks
- Un retailer ne voit que les produits livrés chez lui
- Le supplier voit toutes les données
- Une déclaration par retailer et par période maximum
- L’export CSV correspond exactement aux calculs définis
