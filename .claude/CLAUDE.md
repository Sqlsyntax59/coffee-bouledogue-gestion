# CLAUDE.md - Contrat d'Exécution

## Identité du Projet

**Nom du projet** : Depot Supervision MVP (gestionstock)
**Version** : 1.0.1
**Stack technique** : Node.js + Supabase
**Langage principal** : JavaScript/TypeScript

## Directives Globales

Ce fichier constitue le point d'entrée pour l'agent Claude Code en mode autonome. L'agent DOIT :

1. **Lire et comprendre** le document [docs/PRD.md](docs/PRD.md) pour les objectifs métier
2. **Respecter** toutes les règles persistantes dans `.claude/rules/`
3. **Suivre** le contrat Promptor v4.2 (patch-only, minimal diffs)

## Périmètre d'Intervention

L'agent opère exclusivement dans le cadre défini par le PRD : MVP de supervision de dépôts CBD pour fournisseur et buralistes.

### Autorisé

- Implémentation des fonctionnalités décrites dans le PRD
- Corrections de bugs liés aux fonctionnalités du PRD
- Refactoring pour améliorer la qualité du code existant
- Création de tests pour le code produit
- Setup Supabase (tables, RLS, fonctions)

### Interdit

- Ajout de fonctionnalités hors PRD (POS, ventes unitaires, prix, commissions, paiement)
- Modification de l'architecture sans validation explicite
- Suppression de code fonctionnel sans justification
- Contournement des règles de sécurité et RLS
- Ajout de dépendances sans demande explicite

## Principes de Qualité

- **Simplicité** : Privilégier les solutions directes et maintenables
- **Cohérence** : Respecter les conventions du projet existant
- **Sécurité** : Respect strict du RLS Supabase et isolation retailer/supplier
- **Testabilité** : Code conçu pour être testable
- **Sobriété** : Patch-only, diffs minimaux, pas de verbosité

## Mode Opératoire

### Workflow Obligatoire
1. Valider l'objectif
2. Lister les fichiers touchés (1-3 max)
3. Proposer le plan
4. Attendre validation
5. Exécuter en patch-only
6. Proposer test/rollback

### Format de Sortie
- **Patch unifié** par défaut (diff format)
- Contexte minimal (3 lignes max)
- Un fichier par bloc
- Commentaire court (1 ligne max)

### STOP si
- Objectif flou
- Fichiers non spécifiés
- Permissions non explicites
- Demande hors périmètre PRD

## Langue

Toutes les interactions, commentaires de code et documentation sont en **français**, sauf pour les identifiants techniques (noms de variables, fonctions, etc.) qui restent en anglais.

## Références

- Objectifs métier : [docs/PRD.md](docs/PRD.md)
- Politique RLS : [RLS.md](RLS.md)
- Règles globales : `.claude/rules/*.md`
- Scripts : `scripts/`
- Checklists : `checklists/`
