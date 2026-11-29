# Sauvegarder la base Supabase

L'offre gratuite de Supabase ne fait pas de sauvegarde automatique. Ce mode d'emploi permet de faire, depuis votre ordinateur, une copie datée de toute la base (buralistes, produits, stocks, livraisons, déclarations, comptes).

Chaque copie est enregistrée dans le dossier `sauvegardes/` du projet, sous la forme `supabase-AAAA-MM-JJ_HH-MM.dump`. Ce dossier n'est jamais envoyé sur GitHub.

À faire une fois par semaine, et avant toute grosse modification.

## Étape 1 : installer les outils PostgreSQL (une seule fois)

**Windows**
1. Allez sur https://www.postgresql.org/download/windows/ et téléchargez l'installateur (version 17).
2. Lancez-le. À l'écran « Select Components », gardez seulement **Command Line Tools** (décochez le reste).
3. Terminez l'installation. Le script retrouvera tout seul `pg_dump`.

**Mac** : installez Homebrew puis tapez `brew install postgresql@17`.

## Étape 2 : récupérer l'adresse de connexion

1. Ouvrez https://supabase.com/dashboard et le projet **Gestiondestock**.
2. Cliquez sur le bouton **Connect** en haut de la page (selon la version de l'interface, c'est aussi dans **Project Settings**, puis **Database**, rubrique « Connection string »).
3. Choisissez l'onglet **URI** et la ligne **Session pooler**. Elle ressemble à :
   `postgresql://postgres.xxxx:[YOUR-PASSWORD]@aws-0-eu-west-3.pooler.supabase.com:5432/postgres`
4. Copiez-la et remplacez `[YOUR-PASSWORD]` par le mot de passe de la base.
   Mot de passe oublié ? **Project Settings**, puis **Database**, bouton **Reset database password**. L'application n'utilise pas ce mot de passe, le changer ne la casse pas.

Gardez cette adresse dans votre gestionnaire de mots de passe, jamais dans un fichier du projet.

## Étape 3 : lancer la sauvegarde

**Windows** : ouvrez le dossier du projet, faites clic droit dans un espace vide, puis « Ouvrir dans le terminal », et tapez :

```
powershell -ExecutionPolicy Bypass -File scripts\sauvegarde\sauvegarde-base.ps1
```

**Mac** : ouvrez le Terminal dans le dossier du projet et tapez :

```
bash scripts/sauvegarde/sauvegarde-base.sh
```

Le script vous demande l'adresse : collez-la (elle ne s'affiche pas, c'est normal) puis appuyez sur Entrée. Au bout de quelques secondes, il affiche « Sauvegarde terminée » avec le nom du fichier.

Vous pouvez aussi mettre l'adresse dans la variable d'environnement `SUPABASE_DB_URL` pour ne pas avoir à la coller.

## Étape 4 : mettre la copie à l'abri

Copiez le fichier `.dump` du dossier `sauvegardes/` sur une clé USB ou un espace en ligne personnel (Google Drive, OneDrive). Ce fichier contient toutes les données clients : ne le partagez pas.

## Ce que la sauvegarde ne contient pas

Les **photos des produits** (stockées à part dans Supabase Storage). Pour les garder aussi, téléchargez-les de temps en temps depuis **Storage** dans le tableau de bord Supabase.

## Problèmes fréquents

| Message | Solution |
| --- | --- |
| `pg_dump est introuvable` | Refaire l'étape 1. |
| `password authentication failed` | Mot de passe faux dans l'adresse. Le réinitialiser (étape 2, point 4). |
| `server version mismatch` | Installer une version plus récente des outils PostgreSQL (étape 1). |
| `could not translate host name` ou délai dépassé | Vérifier que vous avez choisi **Session pooler** et non « Direct connection ». |

## Restaurer (en cas de besoin)

Ne le faites pas seul : la restauration écrase des données. Demandez de l'aide en donnant le fichier `.dump` voulu. La commande utilisée sera de la forme `pg_restore --clean --if-exists --no-owner --dbname=<adresse> fichier.dump`.
