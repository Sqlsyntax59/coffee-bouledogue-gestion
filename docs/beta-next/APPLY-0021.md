# Procédure — appliquer la migration 0021 (SEC-01)

> **Remplacé par [`APPLY-MIGRATIONS.md`](APPLY-MIGRATIONS.md)**, qui couvre 0021 à 0024, l'ordre de déploiement et le retour arrière. Conservé pour mémoire.

À exécuter **par le propriétaire**, d'abord sur le **staging**, puis en production. Aucune de ces étapes n'a été jouée par l'assistant sur un environnement réel.

> **`0023_delete_retailer_atomic.sql`** (ARCH-02, branche `fix/delete-retailer-atomic`) s'applique après `0022` ; elle ajoute la RPC `delete_retailer_if_empty`, réservée au `service_role`. Elle est utilisée par la route `delete-retailer` de la branche `fix/delete-retailer-atomic` : **appliquer `0023` avant de déployer ce code**, sinon la suppression d'un détaillant renverra une erreur 500. Vérification après application : `SELECT grantee FROM information_schema.routine_privileges WHERE routine_name = 'delete_retailer_if_empty'` ne doit lister que `service_role` (et le propriétaire).
>
> La migration `0022_cancel_consignment_stock_guard.sql` (BIZ-01, branche `fix/cancel-consignment-stock-guard`) s'applique de la même façon, **après** `0021`. Elle remplace le corps de `cancel_consignment` (refus si l'annulation rend le stock négatif). Elle a été testée sur base locale : sans elle, annuler une livraison dont le stock a été vendu fait passer le stock de 6 à −4. Pour la vérifier après application : annuler une livraison dont une partie a été vendue doit renvoyer « Cannot cancel: … negative stock ».

La migration (`supabase/migrations/0021_secure_create_consignment.sql`) est non destructive : elle remplace le corps de `create_consignment` et ajuste des droits `EXECUTE`. Aucune table ni donnée n'est modifiée. Elle a été appliquée et testée sur une base locale (21 migrations, RLS 14/14).

## 0. Précautions
- [ ] Sauvegarde de la base (Supabase → Database → Backups, ou `pg_dump`).
- [ ] Repérer l'heure : faible activité (les appels `create_consignment` en cours échoueraient quelques secondes).
- [ ] Ne **pas** utiliser `supabase db push` depuis ce dépôt sans vérifier la cible : `supabase/.temp/project-ref` pointe vers un projet réel (production probable). Vérifier avec `supabase projects list` avant toute commande distante.

## 1. Vérifier l'état avant (staging)
Dans le SQL Editor du projet de **staging** :
```sql
-- qui peut exécuter create_consignment ? (avant : PUBLIC/anon présents)
SELECT grantee, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public' AND routine_name = 'create_consignment';

-- la migration 0011 a été partiellement appliquée une fois (cf. 0015) : lister les politiques
SELECT tablename, policyname, cmd FROM pg_policies
WHERE schemaname = 'public' ORDER BY tablename, policyname;
```
Comparer les politiques avec celles attendues par les migrations (0007, 0011, 0014, 0015). Noter tout écart.

## 2. Appliquer
Coller le contenu de `0021_secure_create_consignment.sql` dans le SQL Editor du staging et exécuter, **ou** `supabase db push` après `supabase link --project-ref <ref-staging>`.

## 3. Vérifier après
Rejouer la requête `routine_privileges` : `PUBLIC` et `anon` ne doivent plus apparaître pour `create_consignment` ni pour les 6 autres RPC listées dans la migration ; `authenticated` doit rester.

Test fonctionnel (staging) :
- [ ] En admin dans l'application, créer une livraison depuis `/supplier/consignments` → OK.
- [ ] Appel anonyme de la RPC avec la clé publique → `permission denied`.
- [ ] Appel avec un compte détaillant → `Access denied: only supplier can create consignments`.
- [ ] Parcours détaillant : stock, ventes, ajustements, ledger → inchangés.
- [ ] Rejouer `npm run test:rls` contre le staging **uniquement si** les comptes de test y existent (sinon ne pas le lancer : ses scripts créent et suppriment des données).

## 4. Production
Refaire les étapes 0 à 3 en production, après validation du staging. Rollback : restaurer la sauvegarde, ou ré-exécuter la définition de `create_consignment` de `0020_create_consignment_rpc.sql` (cela **réintroduit** la faille).

## 5. Après
- [ ] Cocher les cases B de `RELEASE-CHECKLIST.md`.
- [ ] Noter la date d'application dans `docs/CHANGELOG.md`.
