# Guide Utilisateur — Depot Supervision

> Ce guide s'adresse à tous les **points de vente** (buralistes, épiceries, petits commerces) et au **fournisseur**. Le terme "point de vente" désigne tout commerce partenaire qui reçoit des produits en dépôt.

---

# Partie 1 — Point de vente

## 1. Connexion

1. Accéder à l'application (URL fournie par le fournisseur)
2. Saisir votre **email** et **mot de passe**
3. Cliquer **Se connecter**

### Mot de passe oublié

1. Sur la page de connexion, cliquer **Mot de passe oublié**
2. Saisir votre email → **Envoyer**
3. Consulter votre boîte mail et cliquer le lien de réinitialisation
4. Saisir le nouveau mot de passe

### Première connexion (invitation)

1. Vous recevez un email d'invitation
2. Cliquer le lien → vous arrivez sur le formulaire de mot de passe
3. Choisir votre mot de passe → vous êtes connecté

---

## 2. Stock actuel

**Page : Stock** (`/retailer/stock`)

Cette page affiche votre stock en temps réel, calculé automatiquement par le ledger :

| Colonne | Description |
|---------|-------------|
| SKU | Référence produit |
| Produit | Nom du produit |
| Quantité | Stock actuel (livraisons - ventes - ajustements) |

> Le stock est en **lecture seule**. Il se met à jour automatiquement après chaque livraison, déclaration de ventes ou ajustement.

---

## 3. Déclarer les ventes

**Page : Ventes** (`/retailer/sales-report`)

### Créer un rapport de ventes

1. Les dates sont pré-remplies au **mois précédent** (modifiable)
2. Pour chaque produit, saisir la **quantité vendue**
3. Ajouter une **note** si nécessaire (ex: "Mois calme")
4. Cliquer **Enregistrer les ventes**

### Contraintes

- La quantité vendue ne peut pas dépasser le stock disponible
- Un seul rapport par période (même dates début/fin) — si un rapport existe déjà, il s'affiche en lecture seule
- Pour corriger un rapport existant : **Supprimer** l'ancien puis en créer un nouveau

### Supprimer un rapport existant

1. Sélectionner les mêmes dates que le rapport à supprimer
2. Le rapport existant s'affiche automatiquement
3. Cliquer le bouton rouge **Supprimer**
4. Confirmer dans la popup

> La suppression annule automatiquement les mouvements de stock correspondants.

---

## 4. Ajustements

**Page : Ajustements** (`/retailer/adjustments`)

Les ajustements servent à corriger le stock en cas de casse, perte ou erreur d'inventaire.

1. Sélectionner le **produit**
2. Saisir la **quantité** :
   - Nombre **négatif** = perte/casse (ex: `-3`)
   - Nombre **positif** = ajout/correction (ex: `+2`)
3. Saisir une **raison** (obligatoire, ex: "Casse transport")
4. Cliquer **Enregistrer l'ajustement**

> Le stock ne peut jamais devenir négatif. Si l'ajustement ferait passer le stock sous zéro, une erreur s'affiche.

### Historique

Les **20 derniers ajustements** s'affichent sous le formulaire avec la date, le produit, le delta et la raison.

---

## 5. Historique (Ledger)

**Page : Ledger** (`/retailer/ledger`)

Le ledger est l'historique complet de tous les mouvements de stock.

### Filtrer par date

Utiliser les champs **Date début** et **Date fin** (par défaut : 30 derniers jours). Pagination par **50 mouvements** par page.

### Types de mouvements

| Type | Signification |
|------|---------------|
| CONSIGNMENT_POSTED | Livraison reçue (+stock) |
| CONSIGNMENT_CANCELLED | Livraison annulée (-stock) |
| SALE | Ventes déclarées (-stock) |
| ADJUSTMENT | Correction manuelle (+/-stock) |

### Colonnes

| Colonne | Description |
|---------|-------------|
| Date | Date et heure du mouvement |
| SKU | Référence produit |
| Produit | Nom du produit |
| Type | Type de mouvement (voir ci-dessus) |
| Delta | Variation de quantité (+/-) |
| Note | Détail ou raison |

---

## 6. Déconnexion

Cliquer **Déconnexion** en haut à droite de n'importe quelle page.

---

# Partie 2 — Fournisseur (Admin)

## 7. Dashboard

**Page : Dashboard** (`/supplier`)

Vue d'ensemble de tous les points de vente :
- **Stock total** par point de vente (calculé depuis le ledger)
- **Alerte rouge** si un point de vente n'a pas soumis de déclaration le mois précédent
- Liens rapides vers le stock détaillé et l'historique ledger

---

## 8. Gestion des Points de vente

**Page : Retailers** (`/supplier/retailers`)

### Créer un point de vente

1. Cliquer **Ajouter un retailer**
2. Remplir nom, adresse, téléphone
3. (Optionnel) Cocher **Créer un accès utilisateur** → saisir l'email du point de vente
4. Cliquer **Créer** → le point de vente reçoit un email d'invitation

### Modifier / Désactiver / Supprimer

- **Modifier** : cliquer l'icône édition, modifier les champs, sauvegarder
- **Désactiver** : toggle actif/inactif (le point de vente ne peut plus se connecter)
- **Supprimer** : supprime le point de vente et son compte utilisateur associé

---

## 9. Gestion des Produits

**Page : Produits** (`/supplier/products`)

1. Cliquer **Ajouter un produit**
2. Saisir le **SKU** (unique) et le **nom**
3. (Optionnel) Ajouter une **miniature** (compression automatique)
4. Cliquer **Créer**

> Un produit ne peut pas être supprimé s'il a du stock chez un point de vente.

---

## 10. Livraisons (Consignments)

**Page : Livraisons** (`/supplier/consignments`)

### Cycle de vie

| Statut | Description |
|--------|-------------|
| **DRAFT** | Brouillon, pas encore validé, stock inchangé |
| **POSTED** | Validé, stock ajouté chez le retailer |
| **CANCELLED** | Annulé, stock reversé si était POSTED |

### Créer une livraison

1. Sélectionner le **point de vente**
2. Choisir la **date de livraison**
3. Ajouter les **produits** et **quantités**
4. Cliquer **Créer** → statut DRAFT

### Valider

Cliquer **Poster** → le stock est immédiatement crédité chez le point de vente.

### Annuler

Cliquer **Annuler** → saisir une raison. Si la livraison était POSTED, le stock est automatiquement reversé.

> Pagination : **20 livraisons** par page.

---

## 11. Stocks

**Page : Stocks** (`/supplier/stocks`)

Vue d'ensemble du stock total par point de vente. Cliquer sur un point de vente pour voir le **détail par produit** (`/supplier/stocks/{id}`).

### Historique mouvements

Depuis le détail d'un point de vente, accéder à l'**historique complet** des mouvements (`/supplier/stocks/{id}/ledger`). Filtrable par date, paginé par **50 mouvements**.

---

## 12. Export

**Page : Export** (`/supplier/export`)

1. Sélectionner le **point de vente**
2. Choisir la **période** (mois)
3. Choisir le **type** :
   - **Détail** : chaque mouvement individuel
   - **Synthèse** : totaux par produit (livraisons, ventes, ajustements, stock fin)
4. Choisir le **format** : PDF ou CSV
5. Cliquer **Exporter**
