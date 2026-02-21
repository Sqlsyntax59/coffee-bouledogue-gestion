# Guide Administrateur — Fournisseur (Supplier)

## 1. Connexion

1. Accéder à l'application
2. Se connecter avec le compte fournisseur (role `admin`)
3. Vous êtes redirigé automatiquement vers le **Dashboard**

---

## 2. Dashboard

**Page : Dashboard** (`/supplier`)

Vue d'ensemble mensuelle de tous les retailers.

### Utilisation

1. Sélectionner le **mois** en haut (par défaut : mois courant)
2. Pour chaque retailer actif, vous voyez :
   - **Stock actuel** (total en unités, calculé par le ledger)
   - **Statut déclaration mensuelle** (snapshot audit)
3. Cliquer **Voir détail** pour accéder au stock détaillé d'un retailer
4. Cliquer **Voir ledger** pour l'historique des mouvements

---

## 3. Gestion des Retailers

**Page : Retailers** (`/supplier/retailers`)

### Créer un retailer

1. Cliquer **Nouveau retailer**
2. Remplir : **Nom** (obligatoire), Adresse, Téléphone
3. Cocher **Créer accès login** si le retailer doit se connecter
   - Saisir l'**email** du retailer
   - Un email d'invitation sera envoyé automatiquement
4. Cliquer **Créer**

> L'email d'invitation contient un lien pour définir le mot de passe.

### Modifier un retailer

1. Cliquer **Modifier** sur la ligne du retailer
2. Mettre à jour nom, adresse ou téléphone
3. Cliquer **Enregistrer**

### Activer / Désactiver

Cliquer sur le badge **Actif** ou **Inactif** pour basculer. Un retailer inactif ne peut plus se connecter mais ses données sont conservées.

> Pas de suppression possible. Préférer la désactivation.

---

## 4. Gestion des Produits

**Page : Produits** (`/supplier/products`)

### Ajouter un produit

1. Saisir le **SKU** (référence unique) et le **Nom**
2. Cliquer **Ajouter**

### Activer / Désactiver

Cliquer le toggle pour rendre un produit actif ou inactif. Les produits inactifs apparaissent barrés.

### Supprimer

1. Cliquer le bouton rouge **Supprimer**
2. Confirmer dans la popup

> La suppression échoue si des mouvements de stock existent pour ce produit. Préférer la désactivation.

---

## 5. Livraisons (Consignments)

**Page : Livraisons** (`/supplier/consignments`)

### Workflow

```
DRAFT → POSTED → (optionnel) CANCELLED
```

| Statut | Signification |
|--------|---------------|
| DRAFT | Brouillon, pas encore validé. Le stock n'est pas impacté. |
| POSTED | Validé. Le stock du retailer est crédité. |
| CANCELLED | Annulé. Si la livraison était POSTED, le stock est débité (reversal). |

### Créer une livraison

1. Sélectionner le **retailer** destinataire
2. Saisir la **date de livraison**
3. Ajouter une **note** (optionnel)
4. Ajouter les **produits** avec les quantités
5. Cliquer **Créer livraison (DRAFT)**

### Poster (valider le stock)

1. Sur une livraison en DRAFT, cliquer **Poster (valider le stock)**
2. Le stock du retailer est immédiatement crédité

### Annuler une livraison

- **Livraison DRAFT** : cliquer **Annuler** — aucun impact stock
- **Livraison POSTED** : cliquer **Annuler (reversal)** — le stock est automatiquement débité pour compenser

---

## 6. Consulter les Stocks

**Page : Stocks** (`/supplier/stocks`)

### Vue globale

Liste tous les retailers actifs avec leur stock total (en unités).

### Détail par retailer

1. Cliquer sur un retailer
2. Voir le détail produit par produit : SKU, Nom, Quantité

### Ledger d'un retailer

1. Depuis le détail stock, cliquer **Voir ledger**
2. Filtrer par dates
3. Voir l'historique complet des mouvements (identique à la vue retailer)

---

## 7. Export CSV

**Page : Export** (`/supplier/export`)

1. Sélectionner le **retailer**
2. Sélectionner la **période** (YYYY-MM)
3. Cliquer **Télécharger CSV**

### Colonnes du fichier

| Colonne | Description |
|---------|-------------|
| SKU | Référence produit |
| Produit | Nom |
| Livré | Quantité livrée sur la période |
| Vendu | Quantité vendue sur la période |
| Ajustements | Corrections sur la période |
| Delta net | Variation nette sur la période |
| Stock fin | Stock en fin de période |

Le fichier est nommé `statement_[retailerId]_[period].csv`.

---

## 8. Cron — Rappel mensuel

Un job automatique tourne chaque mois pour détecter les retailers qui n'ont pas soumis de rapport de ventes.

### Configuration

| Variable | Description |
|----------|-------------|
| `CRON_SECRET` | Secret pour sécuriser l'endpoint |
| `REMINDER_DAY_OF_MONTH` | Jour du mois où le cron s'exécute |

### Fonctionnement

- Scan tous les retailers actifs
- Vérifie si un `sales_report` existe pour le mois précédent
- Insère un log dans `reminder_logs` pour chaque retailer manquant
- **Idempotent** : un second run le même jour ne crée pas de doublons

### Endpoint

```
POST /api/cron/monthly-reminder
Header: Authorization: Bearer <CRON_SECRET>
```

---

## 9. Sécurité

### Rôles

| Rôle | Accès |
|------|-------|
| `admin` (supplier) | Toutes les pages `/supplier/*`, gestion retailers/produits/livraisons |
| `retailer` | Pages `/retailer/*` uniquement, données isolées par retailer_id |

### RLS (Row Level Security)

Chaque retailer ne voit que ses propres données. L'isolation est garantie par Supabase RLS au niveau de la base de données.

### RPCs

Les opérations critiques (livraisons, ventes, ajustements) passent par des fonctions PostgreSQL `SECURITY DEFINER` qui valident les contraintes métier (anti-negative stock, unicité, etc.) de manière atomique.
