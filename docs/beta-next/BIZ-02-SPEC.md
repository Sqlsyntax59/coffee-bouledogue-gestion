# BIZ-02 — Ajustements de stock : spécification (À VALIDER, NON IMPLÉMENTÉE)

Statut : **proposition en attente de validation humaine**. Aucune migration, aucun code applicatif ni changement de règle n'a été produit. Les tests associés sont écrits (`scripts/biz02-tests.ts`) mais **désactivés par défaut** ; ils échouent tant que la fonctionnalité n'existe pas.

## 1. Situation actuelle (constatée dans le code)

- `create_adjustment(p_retailer_id, p_product_id, p_qty_delta, p_reason)` (migrations 0006/0013) est `SECURITY DEFINER`, appelable par le fournisseur **et** par le détaillant pour son propre stock.
- Un ajustement **négatif** est refusé s'il rend le stock négatif. Un ajustement **positif** est accepté sans limite ni validation : un détaillant peut créer du stock fictif puis le « vendre » via `create_sales_report`.
- L'historique est le ledger `stock_movements` (`movement_type = 'ADJUSTMENT'`, `note` = raison). Il n'y a ni auteur, ni statut, ni décision.
- Le fournisseur peut aussi `INSERT`/`DELETE` directement dans `stock_movements` (politiques RLS, voir SEC-04), ce qui contourne les contrôles de stock.

## 2. Règles cibles (issues de la proposition du propriétaire)

| # | Règle |
|---|-------|
| R1 | Le détaillant déclare ses ventes et signale les écarts de stock. |
| R2 | Un ajustement **positif** demandé par un détaillant nécessite la validation du fournisseur. |
| R3 | Chaque demande et chaque décision est historisée (qui, quand, pourquoi). |
| R4 | Aucun mouvement ne peut compromettre l'intégrité du stock (jamais négatif, pas de double application). |
| R5 | Les règles sont imposées **en base de données** (RPC, contraintes, RLS), pas seulement par l'interface. |

## 3. Conception proposée

### 3.1 Table `stock_adjustment_requests` (nouvelle)
`id uuid pk`, `retailer_id`, `product_id`, `qty_delta int CHECK (qty_delta <> 0)`, `reason text NOT NULL CHECK (length(trim(reason)) > 0)`, `status text CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED'))`, `requested_by uuid` (auth.uid()), `requested_at`, `decided_by uuid NULL`, `decided_at NULL`, `decision_note NULL`, `movement_id uuid NULL` (ligne du ledger créée à l'approbation).
RLS : le détaillant lit ses demandes, le fournisseur lit tout ; **aucune écriture directe** pour personne (tout passe par les RPC).

### 3.2 RPC
- `request_adjustment(p_retailer_id, p_product_id, p_qty_delta, p_reason)` :
  - fournisseur : applique immédiatement (comportement actuel), demande enregistrée `APPROVED` (historique) ;
  - détaillant, `qty_delta < 0` (casse/perte) : applique immédiatement si le stock reste ≥ 0, demande enregistrée `APPROVED` (déclaration auto-approuvée) — **décision D1** ;
  - détaillant, `qty_delta > 0` : crée une demande `PENDING`, **aucun mouvement** ;
  - verrou `pg_advisory_xact_lock` par détaillant comme les autres RPC.
- `decide_adjustment(p_request_id, p_approve boolean, p_note text)` : fournisseur uniquement ; `FOR UPDATE` sur la demande ; refuse une demande déjà décidée ; à l'approbation, insère le mouvement `ADJUSTMENT` (`source_table = 'stock_adjustment_requests'`, `source_id` = id de la demande) et renseigne `movement_id`.
- `cancel_adjustment_request(p_request_id)` : le détaillant annule sa demande tant qu'elle est `PENDING`.
- `create_adjustment` (existante) : conservée pour compatibilité, redirigée vers `request_adjustment` ; un détaillant ne peut plus créer de mouvement positif direct.

### 3.3 Intégrité imposée par la base
- Suppression des politiques `INSERT`/`DELETE` directes sur `stock_movements` pour les utilisateurs (SEC-04) : seuls les RPC `SECURITY DEFINER` écrivent au ledger — **décision D2**.
- `REVOKE ... FROM PUBLIC, anon` sur les nouvelles fonctions (cf. migration 0024).
- Contrainte/trigger empêchant tout `UPDATE` de `stock_movements`.

### 3.4 Interface (hors périmètre de cette spec technique)
Page Ajustements du détaillant : statut « en attente de validation » ; page fournisseur : liste des demandes à traiter, avec notification (e-mail) — **décision D3**.

## 4. Décisions à prendre par le propriétaire

| Id | Question | Recommandation |
|----|----------|----------------|
| D1 | Un ajustement négatif (casse/perte) du détaillant s'applique-t-il tout de suite ? | Oui, avec historique, car il réduit le stock et ne crée pas de risque de stock fictif. Alternative plus stricte : validation aussi pour les négatifs. |
| D2 | Retire-t-on `INSERT`/`DELETE` directs du fournisseur sur le ledger ? | Oui (SEC-04). Toute correction passe par une RPC tracée. |
| D3 | Le fournisseur est-il notifié (e-mail) d'une demande en attente ? | Oui, via le mécanisme d'e-mail existant (Resend). |
| D4 | La suppression d'un rapport de ventes (`delete_*_sales_report`) supprime les mouvements `SALE`. Faut-il la remplacer par un mouvement d'annulation conservé au ledger ? | Oui pour « chaque mouvement historisé » ; changement plus large, à planifier séparément. |
| D5 | Plafond ou seuil au-delà duquel un ajustement négatif demande aussi une validation ? | Pas de plafond au départ ; à réévaluer avec les données réelles. |

## 5. Tests associés

Fichier : `scripts/biz02-tests.ts` — exécutable avec `BIZ02_IMPLEMENTED=1 npm run test:biz02` sur une base **locale** une fois la fonctionnalité implémentée. Sans cette variable, le script affiche « SPEC ONLY » et sort avec le code 0.

| Id | Scénario | Résultat attendu |
|----|----------|------------------|
| T1 | Détaillant demande +5 | Demande `PENDING`, stock inchangé, aucun mouvement |
| T2 | Fournisseur approuve la demande de T1 | Demande `APPROVED`, 1 mouvement `ADJUSTMENT` +5, `movement_id` renseigné, `decided_by/at` renseignés |
| T3 | Fournisseur rejette une demande | Demande `REJECTED`, aucun mouvement |
| T4 | Double approbation (séquentielle) de la même demande | 2ᵉ appel refusé, un seul mouvement |
| T5 | Double approbation concurrente (2 appels simultanés) | Un seul mouvement, stock +5 une seule fois |
| T6 | Détaillant tente d'approuver (sa propre demande ou une autre) | Refusé |
| T7 | Détaillant demande −2 avec stock suffisant (D1) | Appliqué, demande `APPROVED`, stock −2 |
| T8 | Détaillant demande −N supérieur au stock | Refusé, stock inchangé, pas de demande appliquée |
| T9 | Détaillant demande pour le stock d'un autre détaillant | Refusé |
| T10 | Anon appelle les RPC | Refusé (`permission denied`) |
| T11 | Détaillant tente un `INSERT` direct dans `stock_movements` ou `stock_adjustment_requests` | Refusé |
| T12 | Détaillant annule sa demande `PENDING` | `CANCELLED`, aucun mouvement ; impossible si déjà décidée |
| T13 | Historique : chaque demande contient demandeur, date, raison ; décideur et date après décision | Colonnes non nulles |
| T14 | Isolation : un détaillant ne lit que ses demandes | Vrai |
| T15 | Quantité nulle ou raison vide | Refusé |
| T16 | Après une série d'opérations, `vw_current_stock` = somme du ledger et jamais < 0 | Vrai |

## 6. Plan d'implémentation (après validation)

1. Migration `00xx_adjustment_requests.sql` (table, RLS, RPC, `REVOKE`).
2. Adaptation de la page Ajustements (détaillant) et d'une page de validation (fournisseur).
3. Activation de `scripts/biz02-tests.ts` dans `verify:local`.
4. Application sur staging, puis production, selon la procédure de `APPLY-MIGRATIONS.md`.
