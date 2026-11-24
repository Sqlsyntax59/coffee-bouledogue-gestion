# Sauvegarde et restauration — Supabase

À exécuter **par le propriétaire**. Aucune commande de ce document n'a été exécutée contre ta base par l'assistant. Ne jamais coller une chaîne de connexion ou un mot de passe dans un chat ou un fichier versionné.

## 1. Avant toute migration de production

1. **Vérifier ce dont tu disposes** (Supabase → Project Settings → Database → Backups) :
   - plan avec sauvegardes quotidiennes / PITR : noter l'heure de la dernière sauvegarde, et en déclencher une si possible ;
   - plan gratuit : **pas de sauvegarde automatique exploitable** → faire un dump manuel (section 2) avant toute migration.
2. Faire un **dump manuel** même si des sauvegardes automatiques existent (indépendance vis-à-vis du fournisseur).
3. Contrôler le dump (taille non nulle, `pg_restore --list`).
4. **Tester la restauration sur le staging** au moins une fois avant la production.

## 2. Dump manuel

Récupérer la chaîne de connexion (Settings → Database → Connection string, mode *Session pooler* ou direct) dans une variable d'environnement de ton terminal, **sans l'écrire dans un fichier du dépôt** :

```
# PowerShell
$env:DATABASE_URL = "<chaîne de connexion copiée depuis Supabase>"
pg_dump $env:DATABASE_URL --format=custom --no-owner --no-privileges --file "depot-supervision-$(Get-Date -Format yyyyMMdd-HHmm).dump"
pg_restore --list depot-supervision-*.dump | Select-Object -First 20   # contrôle
Remove-Item Env:DATABASE_URL
```

- Le schéma `public` contient les données métier. Les comptes (`auth.users`) et les fichiers (bucket `product-images`, schéma `storage`) sont gérés par Supabase : le dump d'un schéma `auth` complet peut nécessiter des droits que le rôle de connexion n'a pas. À défaut, **exporter la liste des utilisateurs** (Auth → Users) et prévoir de ré-inviter les comptes en cas de perte.
- Conserver le dump hors du dépôt (disque chiffré / stockage privé), avec date et version de la release.

## 3. Restauration

Règle : **restaurer dans une base neuve ou le staging, jamais directement par-dessus la production**.

1. Créer un projet Supabase vide (ou un staging neuf).
2. `pg_restore --no-owner --no-privileges --dbname "<connexion de la base cible>" --clean --if-exists <fichier>.dump`
3. Vérifier : nombre de lignes des tables clés (`retailers`, `products`, `consignments`, `stock_movements`, `sales_reports`) ; `select count(*) from auth.users` ; l'application démarre contre cette base ; `vw_current_stock` cohérente (somme du ledger).
4. Pour une bascule de production : décision humaine (coupure, mise à jour des variables d'environnement Vercel, URL de redirection Auth). Prévoir les e-mails d'invitation et de réinitialisation.

## 4. Après une migration ratée

1. Ne pas relancer en boucle. Lire l'erreur ; les migrations de la release sont idempotentes (`APPLY-MIGRATIONS.md`, section 5).
2. Restaurer seulement si des **données** ont été altérées. Les migrations 0021 à 0024 ne modifient aucune donnée : un échec n'en corrompt pas.

## 5. Ce qui n'est pas couvert

Politique de rétention des sauvegardes, chiffrement, test de restauration périodique, sauvegarde des fichiers du bucket `product-images` : à définir par le propriétaire.
