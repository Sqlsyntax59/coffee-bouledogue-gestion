# Definition of Done — MVP Depot Supervision

## Base technique
- [ ] Projet Next.js démarre sans erreur
- [ ] Supabase CLI configuré et lié au projet
- [ ] Migrations appliquées sans erreur

## Base de données
- [ ] Toutes les tables existent
- [ ] Contraintes SQL actives (FK, unique, check)
- [ ] Format YYYY-MM validé côté DB

## Sécurité (RLS)
- [ ] RLS activée sur toutes les tables
- [ ] Retailer A ne voit rien de Retailer B
- [ ] Retailer ne voit que ses produits livrés
- [ ] Supplier voit tout
- [ ] Aucun accès anonyme aux tables métier

## Fonctionnel Retailer
- [ ] Login email + mot de passe OK
- [ ] Déclaration mensuelle possible
- [ ] Une déclaration max par période
- [ ] UI utilisable sur mobile

## Fonctionnel Supplier
- [ ] Création produits
- [ ] Création consignments + items
- [ ] Dashboard liste retailers
- [ ] Alerte “non déclaré” fonctionnelle

## Export
- [ ] Export CSV par retailer + période
- [ ] Données cohérentes avec calcul estimé
- [ ] Aucune donnée hors périmètre

## Tests
- [ ] Script seed fonctionnel
- [ ] Script tests RLS passe intégralement
