# Guide Utilisateur — Buraliste (Retailer)

## 1. Connexion

1. Accéder à l'application (URL fournie par le fournisseur)
2. Saisir votre **email** et **mot de passe**
3. Cocher "Se souvenir de moi" si vous utilisez un appareil personnel
4. Cliquer **Se connecter**

### Mot de passe oublié

1. Sur la page de connexion, cliquer **Mot de passe oublié**
2. Saisir votre email → **Envoyer**
3. Consulter votre boîte mail et cliquer le lien de réinitialisation
4. Saisir le nouveau mot de passe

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

1. Sélectionner la **période début** et **période fin** (par défaut : dernière semaine)
2. Pour chaque produit, saisir la **quantité vendue**
3. Ajouter une **note** si nécessaire (ex: "Semaine calme")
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
4. Cliquer **Enregistrer**

> Le stock ne peut jamais devenir négatif. Si l'ajustement ferait passer le stock sous zéro, une erreur s'affiche.

---

## 5. Historique (Ledger)

**Page : Ledger** (`/retailer/ledger`)

Le ledger est l'historique complet de tous les mouvements de stock.

### Filtrer par date

Utiliser les champs **Date début** et **Date fin** (par défaut : 30 derniers jours).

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

## 6. Déclaration mensuelle (Audit)

**Page : Déclaration (Audit)** (`/retailer`)

> Cette fonctionnalité est **optionnelle**. Elle sert uniquement de snapshot mensuel pour comparer le stock physique réel avec le stock calculé par le ledger.

1. La période est pré-remplie au mois courant
2. Saisir la quantité réelle en stock pour chaque produit
3. Cliquer **Enregistrer la déclaration**

---

## 7. Déconnexion

Cliquer **Déconnexion** en haut à droite de n'importe quelle page.
