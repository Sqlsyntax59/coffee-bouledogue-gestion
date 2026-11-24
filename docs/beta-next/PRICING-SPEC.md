# Spécification — Tarifs, montants dus et KPI financiers (BIZ-03)

Statut : **à valider par le propriétaire** (aucune ligne de code ni migration écrite). Branche : `feat/pricing` (issue de `design/carbon-amber`).

## 1. Modèle économique (décisions du propriétaire, 2026-11-25)

- Le fournisseur **avance** la marchandise : elle reste sa propriété tant qu'elle n'est pas vendue.
- Le dépôt **paie au réassort** ce qu'il a vendu depuis le réassort précédent. Le paiement est complet.
- Un réassort remplace en général les produits vendus, et peut apporter de nouveaux produits.
- Les **prix sont fixés par dépôt**, en **euros HT**. Aucun calcul de TVA.
- L'application **calcule** (elle n'enregistre pas de paiement) :
  - le montant dû par chaque dépôt ;
  - les paiements potentiels, c'est-à-dire ce que paierait le dépôt s'il vendait tout son stock.
- Le **détaillant n'a pas accès aux prix**. Il voit seulement la valeur approximative de la marchandise qu'il détient, en € HT.

## 2. Règles

| # | Règle |
|---|-------|
| R1 | Chaque produit peut avoir un **prix de cession HT par défaut** ; chaque dépôt peut avoir un **prix spécifique** qui remplace le défaut. Prix effectif = prix du dépôt, sinon prix par défaut, sinon « non valorisé ». |
| R2 | Le prix effectif est **figé sur chaque ligne de vente** au moment de la déclaration : modifier un prix ne change jamais les ventes déjà déclarées. |
| R3 | **Réassort** = livraison passée au statut POSTED (date `posted_at`). Une livraison annulée n'est pas un réassort. |
| R4 | **Montant dû** d'un dépôt = somme (quantité vendue × prix figé) des déclarations de ventes **soumises depuis son dernier réassort**. Il est remis à zéro par le réassort suivant. |
| R5 | **Montant réglé au réassort** : au moment où une livraison est postée, le montant dû est **mémorisé** sur ce réassort (montant, période couverte). L'historique des encaissements reste stable, même si une déclaration est supprimée plus tard. |
| R6 | **Paiements potentiels** (capital avancé) = somme (stock actuel × prix effectif) pour le dépôt. |
| R7 | **Réassort suggéré** : à la création d'une livraison, les quantités vendues depuis le dernier réassort sont proposées produit par produit. On peut les modifier et ajouter de nouveaux produits. Le montant à encaisser s'affiche. |
| R8 | Un produit sans prix effectif est compté à 0 € et **signalé** (« N produits sans prix »), jamais ignoré en silence. |
| R9 | Le détaillant voit uniquement la **valeur totale** de son stock, arrondie à la dizaine d'euros (« environ »). Il ne voit ni prix unitaire, ni valeur par produit, ni montant dû. |

## 3. Données (migration non destructive, ajouts uniquement)

| Objet | Contenu | Lecture | Écriture |
|-------|---------|---------|----------|
| `product_prices` (nouvelle table) | `product_id`, `default_price_ht` | fournisseur | fournisseur |
| `retailer_product_prices` (nouvelle table) | `retailer_id`, `product_id`, `price_ht`, unique (dépôt, produit) | fournisseur | fournisseur |
| `sales_item_prices` (nouvelle table) | `sales_report_item_id`, `unit_price_ht` figé | fournisseur | RPC `create_sales_report` uniquement |
| `consignment_settlements` (nouvelle table) | `consignment_id`, `retailer_id`, `amount_ht`, `sales_from`, `sales_to`, nombre de lignes non valorisées | fournisseur | RPC `post_consignment` uniquement |
| RPC `my_stock_value()` | valeur totale arrondie du stock du détaillant connecté | détaillant (lui seul) | — |

Pourquoi des tables séparées : `products` et `sales_report_items` sont lisibles par les détaillants (RLS). Des colonnes de prix dans ces tables leur seraient visibles.

Évolutions de RPC existantes (validées par tests, comportement métier inchangé hors prix) :
- `create_sales_report` : écrit en plus le prix figé de chaque ligne ;
- `post_consignment` : mémorise en plus le règlement (R5). La règle de stock ne change pas.

## 4. Écrans

| Écran | Ajout |
|-------|-------|
| Produits | prix par défaut HT (colonne + saisie) |
| Retailers → nouvel onglet **Tarifs** du dépôt | grille des produits : prix par défaut, prix du dépôt, saisie rapide |
| Livraisons | bouton **Réassort suggéré** + encadré « À encaisser : X € HT (ventes du … au …) » |
| Tableau de bord | KPI € (capital avancé, à encaisser, encaissé ce mois, dépôts sans réassort depuis N jours) ; colonnes ambre **Capital avancé par dépôt** (équivalent de « Inventory carrying cost » de la référence) ; tableau des dépôts avec montant dû |
| Stock d'un dépôt (fournisseur) | valeur par produit et totale |
| Export | montants HT dans le relevé de synthèse |
| Stock (détaillant) | KPI « Valeur de mon stock ≈ X € HT » (R9) |

## 5. Scénarios de test (écrits avant l'implémentation, exécutés sur base locale)

| # | Scénario | Attendu |
|---|----------|---------|
| T1 | Prix par défaut 10 €, pas de prix dépôt | prix effectif 10 € |
| T2 | Prix par défaut 10 €, prix dépôt 8 € | prix effectif 8 € pour ce dépôt, 10 € pour les autres |
| T3 | Déclaration de 5 unités à 8 €, puis prix passé à 9 € | la ligne reste à 8 €, montant dû 40 € |
| T4 | Réassort posté | montant dû mémorisé (40 €), montant dû courant repart à 0 |
| T5 | Déclaration supprimée après le réassort | montant réglé du réassort inchangé |
| T6 | Livraison annulée | pas un réassort : le montant dû n'est pas remis à zéro |
| T7 | Produit sans prix vendu | compté 0 €, signalé « sans prix » |
| T8 | Stock 12 unités à 8 € | paiements potentiels 96 € |
| T9 | Réassort suggéré | quantités = ventes depuis le dernier réassort, par produit |
| T10 | Détaillant lit `product_prices`, `retailer_product_prices`, `sales_item_prices`, `consignment_settlements` | 0 ligne (RLS) |
| T11 | Détaillant appelle `my_stock_value()` | uniquement son dépôt, arrondi à 10 € |
| T12 | Anonyme appelle les RPC | refusé |
| T13 | Détaillant tente d'écrire un prix | refusé |
| T14 | Non-régression | suites RLS, RPC/ledger, concurrence, E2E inchangées et vertes |

## 6. Points encore ouverts

1. **Ventes déjà déclarées avant la mise en place des prix** : les valoriser au prix actuel (marquées « estimées ») ou les laisser à 0 € ?
2. **Suppression d'une déclaration déjà réglée par un réassort** : la bloquer (recommandé, pour que les montants restent justes) ou la laisser possible ?
3. **Prix par défaut + prix par dépôt** (recommandé : on saisit un prix une fois, on ne change que les exceptions) ou **uniquement des prix par dépôt** ?
4. **Arrondi de la valeur affichée au détaillant** : à la dizaine d'euros (recommandé), ou montant exact ?
