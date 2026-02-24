# PRD — Depot Supervision MVP
**Version**: 2.2
**Statut**: Source de vérité (MVP + Auth + Thumbnails + Export PDF)
**Dernière mise à jour**: 2026-02-24

---

## Objectif produit
Construire un MVP SaaS de supervision de dépôts (consignation) pour un fournisseur CBD déposant des produits chez des buralistes.

Le produit permet :
- Au **fournisseur (Supplier/Admin)** de gérer retailers, produits, livraisons, et d'exporter les données
- Aux **buralistes (Retailers)** de déclarer leurs ventes mensuelles de façon simple

---

## Hors scope explicite
- ❌ PAS de POS (point de vente)
- ❌ PAS de ventes unitaires en temps réel
- ❌ PAS de prix ou tarification
- ❌ PAS de commissions ou calculs de rémunération
- ❌ PAS de paiement ou facturation
- ❌ PAS de calcul comptable ou fiscal
- ❌ PAS de gestion multi-fournisseur (1 seul supplier)

---

## Rôles

### Supplier (Admin)
- **Compte unique** : Owner du système
- **Accès total** : Toutes les données, tous les retailers
- **Interface** : Desktop-first, console admin complète
- **Responsabilités** :
  - Gérer les retailers (CRUD + création accès login)
  - Gérer les produits (CRUD)
  - Créer et gérer les livraisons (consignments)
  - Consulter les stocks en temps réel
  - Exporter les données CSV

### Retailer (Buraliste)
- **1 boutique = 1 compte** : Isolation stricte via RLS
- **Login** : Email + mot de passe (créé par supplier)
- **Interface** : Mobile-first, usage très simple
- **Responsabilités** :
  - Consulter son stock actuel
  - Déclarer ses ventes mensuelles (sales report)
  - Voir l'historique de ses mouvements stock (ledger)
  - Faire des ajustements manuels si autorisé

---

## Parcours fonctionnels

### Parcours Supplier (Admin)

#### 1. Dashboard (`/supplier`)
- **Vue d'ensemble** :
  - Liste de tous les retailers avec status (actif/inactif)
  - Stock total par retailer (temps réel via ledger)
  - Dernière période déclarée par retailer
  - Alerte visuelle si déclaration manquante
- **Actions** :
  - Liens rapides vers détail stock de chaque retailer
  - Accès à toutes les sections (navigation)

#### 2. Gestion des Retailers (`/supplier/retailers`)
- **Liste** :
  - Tous les retailers avec nom, adresse, téléphone, status
  - Badge cliquable actif/inactif (toggle rapide)
  - Bouton "Éditer" pour chaque retailer
- **Créer un retailer** :
  - Formulaire : nom (requis), adresse, téléphone
  - Option : "Créer un accès login" (checkbox)
  - Si activé : email + génération mot de passe automatique
  - Affichage unique des credentials après création (copy to clipboard)
  - Modal de succès avec boutons "Copier email" et "Copier mot de passe"
- **Éditer un retailer** :
  - Modal avec formulaire pré-rempli
  - Modification : nom, adresse, téléphone
  - Validation et mise à jour
- **Toggle actif/inactif** :
  - Clic sur badge → appel API → changement status
  - Pas de confirmation (action réversible)
- **Suppression** :
  - ❌ Non implémentée (préférer désactivation)

#### 3. Gestion des Produits (`/supplier/products`)
- **CRUD complet** :
  - SKU (identifiant unique)
  - Nom du produit
  - Miniature produit (image JPEG, compression client-side 512px max)
  - Status actif/inactif (toggle)
- **Créer un produit** :
  - Formulaire inline : SKU + nom + miniature (optionnelle)
  - Bouton "Ajouter"
- **Miniature produit** :
  - Upload via file input (formats image standard)
  - Compression automatique côté client (Canvas API, JPEG 80%, 512px max)
  - Stockage Supabase Storage bucket `product-images` (public read, supplier write)
  - Clic sur miniature existante → changement d'image
  - Affichée partout où un produit apparaît (supplier + retailer)
- **Activer/Désactiver** :
  - Bouton toggle par produit
  - Produit inactif : ligne barrée (line-through)
- **Supprimer un produit** :
  - Bouton "Supprimer" (rouge)
  - Confirmation obligatoire
  - **Protections** :
    - ❌ Bloqué si produit dans consignment_items (historique livraisons)
    - ❌ Bloqué si produit dans sales_report_items (historique ventes)
    - ❌ Bloqué si produit a du stock restant (stock_movements)
  - Message d'erreur explicite selon le cas
  - ✅ Suppression réussie uniquement si produit jamais utilisé

#### 4. Gestion des Consignments/Livraisons (`/supplier/consignments`)
- **Créer une livraison** :
  - Sélection retailer (dropdown)
  - Date de livraison
  - Note optionnelle
  - Lignes produits : produit + quantité livrée
  - Bouton "Créer la livraison" → status DRAFT
- **Liste des livraisons** :
  - Toutes les livraisons (tous retailers)
  - Colonnes : retailer, date, status, actions
  - Status visuels : DRAFT (gris), POSTED (vert), CANCELLED (rouge)
- **Workflow** :
  - **DRAFT** → **Bouton "Poster"** → POSTED (crée stock_movements)
  - **POSTED** → **Bouton "Annuler"** → CANCELLED (reverse stock_movements)
  - **CANCELLED** : état final, non réversible
- **Validation** :
  - Une livraison POSTED crée des mouvements stock positifs (+qty)
  - Une annulation reverse les mouvements (-qty)
  - Ledger immutable : pas de modification directe des mouvements

#### 5. Consultation des Stocks (`/supplier/stocks`)
- **Vue globale** :
  - Liste de tous les retailers
  - Stock total par retailer (toutes produits agrégés)
  - Lien vers détail de chaque retailer
- **Détail par retailer** (`/supplier/stocks/[retailerId]`) :
  - Stock actuel par produit (qty on hand)
  - Basé sur `vw_current_stock` : SUM(qty_delta) de stock_movements
  - Lien vers ledger détaillé
- **Ledger** (`/supplier/stocks/[retailerId]/ledger`) :
  - Historique complet des mouvements
  - Types : CONSIGNMENT_POSTED, SALE, ADJUSTMENT, CONSIGNMENT_CANCELLED
  - Colonnes : date, produit, type, quantité, note
  - Vue lecture seule (immutabilité ledger)

#### 6. Export (`/supplier/export`)
- **Paramètres** :
  - Sélection retailer
  - Sélection période (YYYY-MM)
  - Type d'export : Détail (traçabilité) / Synthèse (résumé)
  - Format : PDF / CSV
- **Mode Détail (traçabilité)** :
  - 1 ligne = 1 mouvement de stock
  - Colonnes : date, heure, SKU, produit, type (traduit FR), quantité (+/-), note
  - Query directe `stock_movements` avec join `products`
  - Types traduits : Livraison, Vente, Ajustement, Annulation livraison
- **Mode Synthèse (résumé)** :
  - 1 ligne = 1 produit (agrégé sur la période)
  - Colonnes : SKU, produit, livraisons, ventes, ajustements, delta net, stock fin
  - Appel RPC `ledger_statement_lines(retailer_id, period)`
- **Format PDF** :
  - Document A4 paysage stylé (branding violet Depot Supervision)
  - En-tête : titre, nom retailer, période en français, date génération
  - Tableau avec lignes alternées, badges colorés par type, quantités vert/rouge
  - Ligne de totaux (mode détail)
  - Généré via `window.print()` (zéro dépendance)
- **Format CSV** :
  - Téléchargement direct avec BOM UTF-8 (compatibilité Excel FR)
  - Nom fichier inclut nom du retailer et période
- **Usage** :
  - Données estimées (non contractuelles)
  - Pour analyse, comptabilité interne et traçabilité

---

### Parcours Retailer (Buraliste)

#### 1. Login (`/login`)
**Mode Login Classique**
- Email + mot de passe (fournis par supplier)
- Remember me checkbox (UI-only, préparation future)
- Messages d'erreur explicites ("Email ou mot de passe incorrect")
- Redirect automatique vers `/retailer/stock` après login
- Logo agrandi (320x320px) + watermark global

**Mode Forgot Password**
- Lien "Mot de passe oublié ?" sur page login
- Formulaire email uniquement
- Envoi email reset password via Supabase Auth
- Email contient lien sécurisé vers mode recovery
- Message succès : "Email envoyé avec succès ! Vérifiez votre boîte de réception"

**Mode Recovery (Reset Password)**
- Accès via lien email Supabase (token dans URL hash)
- Détection automatique token recovery
- Formulaire : nouveau mot de passe + confirmation
- Validation : min 6 caractères, passwords identiques
- Après succès : redirect vers mode login
- Message : "Mot de passe modifié avec succès !"

#### 2. Dashboard (`/retailer`)
- **Vue d'ensemble** :
  - Stock actuel résumé (produits + quantités)
  - Liens rapides :
    - "Voir mon stock" → `/retailer/stock`
    - "Déclarer mes ventes" → `/retailer/sales-report`
    - "Historique" → `/retailer/ledger`
    - "Ajustements" → `/retailer/adjustments` (si autorisé)

#### 3. Consultation Stock (`/retailer/stock`)
- **Vue lecture seule** :
  - Liste de tous les produits livrés à ce retailer
  - Quantité en stock pour chaque produit
  - Basé sur `vw_current_stock` filtrée par retailer_id
- **RLS** : Ne voit que ses propres produits

#### 4. Déclaration Mensuelle (`/retailer/sales-report`)
- **Sélection période** :
  - YYYY-MM (par défaut : mois courant)
  - Bouton "Voir la période"
- **Détection rapport existant** :
  - Si rapport existe déjà : affichage en lecture seule
  - Bouton "Supprimer ce rapport" (confirmation obligatoire)
  - Si supprimé : formulaire de saisie réapparaît
- **Saisie des ventes** :
  - Liste des produits livrés à ce retailer (via consignments)
  - Input quantité vendue par produit (entier ≥ 0)
  - Bouton "Enregistrer les ventes"
- **Validation** :
  - Stock suffisant : qty_sold ≤ stock_on_hand (anti-negative)
  - Si insuffisant : erreur explicite "Stock insuffisant pour produit X"
  - Une seule déclaration par (retailer_id, period_start, period_end)
- **Effet** :
  - Appel RPC `create_sales_report(...)` :
    - Crée sales_report + sales_report_items
    - Crée stock_movements type SALE (qty_delta négatif)
  - Stock déduit automatiquement
- **Suppression** :
  - Bouton "Supprimer ce rapport" (si rapport existe)
  - Confirmation : "Voulez-vous vraiment supprimer ?"
  - Suppression cascade : sales_report → items → stock_movements
  - Stock restauré automatiquement (via suppression mouvements)

#### 5. Historique Ledger (`/retailer/ledger`)
- **Vue lecture seule** :
  - Tous les mouvements stock de ce retailer
  - Types : CONSIGNMENT_POSTED, SALE, ADJUSTMENT, CONSIGNMENT_CANCELLED
  - Colonnes : date, produit, type, quantité, note
  - Permet de comprendre l'évolution du stock

#### 6. Ajustements Manuels (`/retailer/adjustments`)
- **Créer un ajustement** :
  - Sélection produit
  - Quantité delta (+/- entier)
  - Raison obligatoire (texte)
  - Bouton "Créer l'ajustement"
- **Validation** :
  - Si delta négatif : vérifier stock suffisant (anti-negative)
  - Appel RPC `create_adjustment(retailer_id, product_id, qty_delta, reason)`
- **Effet** :
  - Crée stock_movement type ADJUSTMENT
  - Stock mis à jour immédiatement
- **RLS** : Ne peut ajuster que son propre stock

---

## Données métier

### Quantités
- **Type** : Entiers (INTEGER)
- **Contraintes** : Toujours ≥ 0 dans l'interface
- **Validation anti-negative** : RPC côté serveur (PostgreSQL)

### Déclarations mensuelles
- **Fréquence** : 1 par mois par retailer
- **Contrainte** : UNIQUE(retailer_id, period_start, period_end)
- **Suppression** : Possible avec cascade (items + mouvements)
- **Re-création** : Possible après suppression

### Calculs stock
- **Single source of truth** : table `stock_movements` (ledger)
- **Stock actuel** : `SUM(qty_delta)` groupé par (retailer_id, product_id)
- **View** : `vw_current_stock` pour requêtes optimisées

### Export (Détail + Synthèse, PDF + CSV)
- **Mode Détail** : date, heure, SKU, produit, type (FR), quantité, note
- **Mode Synthèse** : SKU, produit, livraisons, ventes, ajustements, delta net, stock fin
- **Format PDF** : A4 paysage, branding, badges colorés, totaux
- **Format CSV** : BOM UTF-8, nom fichier avec retailer et période
- **Données estimées** : Marqué comme non contractuel
- **RPC** : `ledger_statement_lines(retailer_id, period TEXT)` (mode synthèse)
- **Query directe** : `stock_movements` + `products` (mode détail)

### Miniatures Produits
- **Stockage** : Supabase Storage bucket `product-images` (public read)
- **Upload** : Compression client-side Canvas API (512px max, JPEG 80%)
- **Chemin DB** : `products.thumbnail_path` (TEXT, nullable)
- **Affichage** : Toutes les pages supplier et retailer où un produit apparaît
- **Utilitaire** : `src/lib/imageUtils.ts` (compressImage)

---

## Architecture technique

### Stack
- **Frontend** : Next.js 15 (App Router), React, TypeScript, Tailwind CSS
- **Backend** : Supabase (PostgreSQL + Auth + RLS)
- **Deployment** : Vercel (frontend) + Supabase Cloud (backend)

### Database Tables

#### Tables principales
- `profiles` : Mapping user ↔ role ↔ retailer
- `retailers` : Buralistes (id, name, address, phone, is_active)
- `products` : Produits CBD (id, sku, name, is_active, thumbnail_path)
- `consignments` : Livraisons (id, retailer_id, date, status, notes)
- `consignment_items` : Lignes livraisons (id, consignment_id, product_id, qty_delivered)
- `stock_movements` : **LEDGER** (id, retailer_id, product_id, qty_delta, movement_type, source_table, source_id, note, created_at)
- `sales_reports` : Déclarations mensuelles (id, retailer_id, period_start, period_end, note, submitted_at)
- `sales_report_items` : Lignes déclarations (id, report_id, product_id, qty_sold)

#### Views
- `vw_current_stock` : Agrégation temps réel du stock par (retailer_id, product_id)

#### Tables legacy (deprecated)
- `stock_declarations` : ⚠️ Remplacée par sales_reports + ledger
- `stock_declaration_items` : ⚠️ Remplacée par sales_report_items

### RPC Functions (SECURITY DEFINER)
- `is_supplier()` : Helper vérification rôle
- `my_retailer_id()` : Helper récupération retailer_id du user connecté
- `post_consignment(consignment_id)` : Poster une livraison → crée mouvements stock
- `cancel_consignment(consignment_id, reason)` : Annuler une livraison → reverse mouvements
- `create_sales_report(retailer_id, period_start, period_end, note, items JSONB)` : Créer déclaration → items + mouvements
- `create_adjustment(retailer_id, product_id, qty_delta, reason)` : Créer ajustement manuel
- `ledger_statement_lines(retailer_id, period TEXT)` : Export CSV par période

### API Routes (Next.js Server-Side)
- `POST /api/admin/create-retailer` : Créer retailer + option accès login (admin only, Bearer token)
- `PATCH /api/admin/update-retailer` : Modifier retailer (admin only, Bearer token)
- `DELETE /api/admin/delete-product` : Supprimer produit avec protections (admin only, Bearer token)

### Security (RLS)
- **Isolation stricte** : Retailer ne voit que ses données (RLS policies)
- **Service role key** : Utilisée uniquement côté serveur (API routes)
- **SECURITY DEFINER** : Fonctions RPC avec `SET search_path = public` (migration 0010)
- **Anti-negative stock** : Validations dans RPC (PostgreSQL)
- **Tests automatisés** : 11 tests RLS (scripts/rls-tests.ts)

---

## Critères d'acceptation (fonctionnels)

### Supplier
- ✅ Peut créer/éditer/désactiver retailers
- ✅ Peut créer des accès login pour retailers (email + mot de passe)
- ✅ Credentials affichés une seule fois après création (copy to clipboard)
- ✅ Peut créer/éditer/activer/désactiver produits
- ✅ Peut supprimer produits jamais utilisés (protections actives)
- ✅ Peut créer livraisons DRAFT
- ✅ Peut poster livraisons → stock augmente chez retailer
- ✅ Peut annuler livraisons POSTED → stock reverse
- ✅ Peut consulter stock de tous retailers en temps réel
- ✅ Peut exporter CSV par retailer et période

### Retailer
- ✅ Peut se connecter avec email/mot de passe fourni par supplier
- ✅ Voit uniquement son propre stock (RLS)
- ✅ Voit uniquement les produits livrés chez lui
- ✅ Peut créer déclaration mensuelle (1 par période max)
- ✅ Déclaration bloquée si stock insuffisant (anti-negative)
- ✅ Peut supprimer déclaration existante (avec confirmation)
- ✅ Peut re-créer déclaration après suppression
- ✅ Peut consulter historique ledger (lecture seule)
- ✅ Peut créer ajustements manuels (avec validation anti-negative)

### Sécurité
- ✅ Retailer A ne peut jamais voir données Retailer B
- ✅ Retailer ne peut pas accéder routes `/supplier/*`
- ✅ Supplier voit toutes les données
- ✅ Ledger immutable (pas d'UPDATE/DELETE direct sur stock_movements)
- ✅ RLS testée et validée (11/11 tests pass)

### Export
- ✅ Mode détail : chaque mouvement avec date, heure, type et quantité
- ✅ Mode synthèse : totaux agrégés par produit
- ✅ Format PDF avec branding et mise en page professionnelle
- ✅ Format CSV avec BOM UTF-8 pour Excel FR
- ✅ Données cohérentes avec stock affiché dans l'app
- ✅ Marqué comme "estimé" (non contractuel)

### Miniatures Produits
- ✅ Upload et compression côté client (Canvas API, 512px, JPEG 80%)
- ✅ Stockage Supabase Storage (bucket public, write supplier-only)
- ✅ Affichées sur toutes les pages supplier et retailer
- ✅ Dropdown custom avec miniatures (page ajustements retailer)

---

## Non-Functional Requirements

### Performance
- Build < 10s ✅ (5.3s actuellement)
- Page load First JS < 200kB ✅ (102-159kB actuellement)
- Requêtes DB optimisées avec indexes ✅

### Scalability
- Support 100+ retailers sans dégradation ✅ (indexes optimisés)
- Pagination si nécessaire (à implémenter si >100 retailers)

### Availability
- Target uptime : 99% minimum
- Backups automatiques Supabase : quotidiens

### Maintainability
- Code TypeScript type-safe ✅
- Documentation complète (PRD, RLS, STATUS, CHANGELOG) ✅
- Tests automatisés RLS ✅
- Migrations versionnées et testées ✅

### Usability
- Interface retailer mobile-first ✅
- Interface supplier desktop-first ✅
- Messages d'erreur explicites ✅
- Confirmations pour actions irréversibles ✅

---

## Changelog PRD

| Version | Date | Changements |
|---------|------|-------------|
| 1.0 | 2026-01-01 | Version initiale |
| 2.0 | 2026-01-18 | Mise à jour complète post-implémentation MVP :<br>- Ajout gestion retailers (CRUD + accès login)<br>- Ajout suppression produits avec protections<br>- Ajout système ledger (stock_movements)<br>- Ajout workflow consignments (DRAFT/POSTED/CANCELLED)<br>- Ajout suppression déclarations<br>- Ajout ajustements manuels<br>- Mise à jour tous les parcours avec détails implémentation |
| 2.1 | 2026-01-20 | Auth Evolution v1.0.1 :<br>- Ajout système auth 3-modes (login/forgot/recovery)<br>- Ajout remember me checkbox (UI-only)<br>- Ajout forgot password par email<br>- Ajout password recovery depuis lien email<br>- Redirect retailers vers /retailer/stock au lieu de /retailer<br>- Messages d'erreur explicites<br>- Suspense boundary Next.js 15 |
| 2.2 | 2026-02-24 | Thumbnails + Export enrichi :<br>- Miniatures produits (upload, compression, storage Supabase)<br>- Affichage miniatures sur toutes les pages supplier et retailer<br>- Export mode détail (traçabilité ligne par ligne)<br>- Export PDF (A4 paysage, branding, badges colorés)<br>- CSV avec BOM UTF-8 pour Excel FR<br>- Migration 0017 (thumbnail_path) + 0018 (storage policies) |

---

**Maintenu par** : Claude Code (Release Lead)
**Approuvé par** : [Product Owner] (à remplir)
**Prochaine révision** : Après beta interne (2026-02-04)
