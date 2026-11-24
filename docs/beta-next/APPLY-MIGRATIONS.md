# Ordre d'application des migrations — release 1.4.0-beta.1

Remplace `APPLY-0021.md` pour l'ensemble des migrations de la release. À exécuter **par le propriétaire**, d'abord sur le **staging**, puis en production. Aucune de ces étapes n'a été jouée par l'assistant sur un environnement réel : elles ont été validées sur une base locale vierge (24 migrations, suite `npm run verify:local`).

## 1. Migrations de la release

| Ordre | Fichier | Corrige | Nature | Dépendance code |
|-------|---------|---------|--------|-----------------|
| 1 | `0021_secure_create_consignment.sql` | SEC-01 (P0) | remplace `create_consignment` (garde `is_supplier`, validation), `REVOKE` PUBLIC/anon sur 7 RPC | aucune |
| 2 | `0022_cancel_consignment_stock_guard.sql` | BIZ-01 | remplace `cancel_consignment` (refus si stock négatif) | aucune |
| 3 | `0023_delete_retailer_atomic.sql` | ARCH-02 | **ajoute** `delete_retailer_if_empty` (service_role uniquement) | **le code 1.4.0 en dépend** |
| 4 | `0024_revoke_anon_execute_remaining_rpcs.sql` | durcissement | `REVOKE` anon sur `statement_lines`, `ledger_statement_lines` ; privilèges par défaut | aucune |

Aucune de ces migrations ne supprime de table, de colonne ni de donnée. Toutes sont rejouables (`CREATE OR REPLACE`, `REVOKE`/`GRANT` idempotents).

## 1 bis. Méthode simple : un seul fichier SQL

`supabase/staging-apply-0021-0024.sql` regroupe les 4 migrations dans l'ordre, en **une seule transaction** (si une instruction échoue, rien n'est appliqué). Il est généré à partir des fichiers de `supabase/migrations/` : ne pas le modifier à la main.

1. Ouvre le projet Supabase du **staging** (pas la production) → **SQL Editor** → *New query*.
2. Colle le contenu du fichier, clique sur **Run**. Résultat attendu : « Success. No rows returned ».
3. Lance les requêtes de vérification de la section 4.

Testé sur une base locale à l'état « 0001 à 0020 » : accès anonyme à `create_consignment` fermé après application, rejeu du même fichier sans erreur (idempotent), tests RPC (20/20) et RLS (14/14) verts.

Limite : appliquer par le SQL Editor n'inscrit pas les versions dans `supabase_migrations.schema_migrations`. Ce n'est pas gênant tant que tu n'utilises pas la CLI Supabase (`supabase db push`) ; si tu l'utilises plus tard, elle rejouera ces 4 fichiers, qui sont idempotents.

## 2. Ordre de déploiement

1. Sauvegarde (voir `BACKUP-RESTORE.md`).
2. **Migrations d'abord**, dans l'ordre 0021 → 0024. L'ancien code reste compatible avec les 4 migrations (rien n'est supprimé ni renommé).
3. **Puis le code** 1.4.0-beta.1 (la route `delete-retailer` appelle `delete_retailer_if_empty` : sans `0023`, la suppression d'un détaillant renvoie une erreur 500).
4. Vérifications (section 4), puis test de fumée (`STAGING-DEPLOYMENT.md`).

## 3. État préalable à contrôler

Les migrations 0001–0020 doivent déjà être appliquées. Sur la base cible :
```sql
select version from supabase_migrations.schema_migrations order by version;  -- 0001 … 0020 attendus
select tablename, policyname, cmd from pg_policies where schemaname='public' order by 1,2;
```
Comparer les politiques avec celles décrites par les migrations 0002, 0007, 0011, 0014, 0015 : la migration 0011 a été partiellement appliquée une fois (cf. en-tête de 0015). Noter tout écart **avant** d'appliquer la suite. Si l'historique `schema_migrations` n'existe pas (migrations passées à la main), appliquer par le SQL Editor dans l'ordre, fichier par fichier.

## 4. Vérifications après application

```sql
-- 4.1 aucune RPC SECURITY DEFINER exécutable par anon, hors helpers RLS (attendu : is_supplier, my_retailer_id)
select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE');

-- 4.2 delete_retailer_if_empty : authenticated = false, service_role = true
select has_function_privilege('authenticated', p.oid, 'EXECUTE'), has_function_privilege('service_role', p.oid, 'EXECUTE')
from pg_proc p where p.proname = 'delete_retailer_if_empty';

-- 4.3 RLS actif partout (attendu : aucune ligne)
select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r' and not c.relrowsecurity;
```
Tests fonctionnels (staging) : créer une livraison en admin (OK) ; appel anonyme de `create_consignment` avec la clé publique (refusé) ; annuler une livraison dont une partie a été vendue (refusé : « Cannot cancel … negative stock ») ; supprimer un détaillant vide (OK) et un détaillant avec livraison (refusé).

## 5. Retour arrière

Le code et la base se rétractent séparément. **Ne jamais restaurer la base en cas de simple bug applicatif** : revenir d'abord au code précédent (Vercel → Deployments → Promote une version antérieure).

| Migration | Retour arrière | Conséquence |
|-----------|----------------|-------------|
| 0024 | `GRANT EXECUTE ON FUNCTION public.statement_lines(UUID,TEXT), public.ledger_statement_lines(UUID,TEXT) TO anon;` | réexpose les fonctions à anon (déconseillé) |
| 0023 | revenir **d'abord** au code précédent, puis `DROP FUNCTION public.delete_retailer_if_empty(UUID);` | l'ancien code n'utilise pas cette fonction |
| 0022 | recréer `cancel_consignment` avec le corps de `0013_fix_atomicity.sql` | l'annulation peut de nouveau rendre le stock négatif |
| 0021 | recréer `create_consignment` avec le corps de `0020_create_consignment_rpc.sql` | **réintroduit la faille SEC-01** (déconseillé) |

Si une migration échoue au milieu : elles sont indépendantes ; corriger la cause et rejouer le fichier (idempotent).
