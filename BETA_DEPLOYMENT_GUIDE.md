# Guide Déploiement Beta v1.0.1

**Version**: v1.0.1
**Date**: 2026-01-18
**Statut**: ✅ Prêt pour déploiement beta
**Environnement cible**: Staging → Beta

---

## 🎯 Objectifs Beta

### Phase Beta
- **Durée**: 2-4 semaines
- **Participants**: 5-10 retailers test
- **Focus**: Validation workflows réels + monitoring

### Critères Succès
- ✅ 0 bug bloquant
- ✅ Taux succès création compte > 95%
- ✅ Feedback positif retailers (> 80%)
- ✅ Performance conforme (< 2s page load)

---

## 📋 Pré-requis

### Vérifications
- ✅ Tag v1.0.1 créé et poussé
- ✅ Release notes disponibles
- ✅ Tests E2E 100% validés
- ✅ Build production réussi
- ✅ Logs sécurisés (pas de données sensibles)

### Environnements

#### Staging (Test interne)
- **URL**: À configurer (ex: staging.depot-supervision.app)
- **DB**: Supabase projet staging
- **Objectif**: Tests avant beta

#### Beta (Utilisateurs réels)
- **URL**: À configurer (ex: beta.depot-supervision.app)
- **DB**: Supabase projet production (isolé)
- **Objectif**: Validation réelle

---

## 🚀 Étapes Déploiement

### 1. Déploiement Staging

#### A. Configuration Vercel

**Option 1 : Nouveau projet Vercel (recommandé)**
```bash
# Cloner le repo
git clone https://github.com/Sqlsyntax59/depot-supervision.git
cd depot-supervision
git checkout v1.0.1

# Installer Vercel CLI
npm install -g vercel

# Login Vercel
vercel login

# Déployer staging
vercel --prod
```

**Configuration Vercel** :
1. Framework Preset : `Next.js`
2. Build Command : `npm run build`
3. Output Directory : `.next`
4. Install Command : `npm install`

#### B. Variables d'Environnement Vercel

Ajouter dans Vercel Dashboard → Settings → Environment Variables :

```bash
# Supabase Configuration (staging)
NEXT_PUBLIC_SUPABASE_URL=https://[staging-project].supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhb...
SUPABASE_SERVICE_ROLE_KEY=eyJhb...
```

**⚠️ Important** :
- Utiliser un projet Supabase **staging** séparé
- Ne pas utiliser les credentials production
- Service role key doit avoir permissions `auth.users.create`

#### C. Configuration Supabase Staging

1. **Créer projet staging** : https://app.supabase.com
   - Nom : `depot-supervision-staging`
   - Region : Même que production

2. **Exécuter migrations** :
   ```bash
   # Copier migrations depuis local
   cd supabase/migrations

   # Exécuter dans SQL Editor Supabase
   # Ordre : 0001.sql → 0010.sql
   ```

3. **Seed data test** :
   ```bash
   npm run seed
   ```

4. **Vérifier RLS** :
   ```bash
   npm run test:rls
   ```

#### D. Tests Staging

**Checklist Tests Staging** :
- [ ] Page login accessible
- [ ] Login supplier fonctionne
- [ ] Création retailer avec accès login
- [ ] Logs `[DEBUG]` visibles dans Vercel logs
- [ ] Login retailer avec credentials créés
- [ ] Création livraison DRAFT
- [ ] Post livraison → POSTED
- [ ] Vérification stock créé
- [ ] Déclaration mensuelle retailer
- [ ] Export CSV

**Commandes vérification** :
```bash
# Voir logs Vercel en temps réel
vercel logs --follow

# Tester API directement
curl https://staging.depot-supervision.app/api/health
```

---

### 2. Déploiement Beta

#### A. Projet Vercel Beta

**Méthode recommandée** : Branch deployment

1. **Créer branch beta** :
   ```bash
   git checkout -b beta
   git push origin beta
   ```

2. **Configurer Vercel** :
   - Dashboard → Settings → Git
   - Production Branch : `beta`
   - Deploy preview : `master`

3. **URL beta** :
   - Automatique : `depot-supervision-beta.vercel.app`
   - Ou domaine custom : `beta.votre-domaine.com`

#### B. Base de Données Beta

**Option 1 : Projet Supabase dédié beta** (recommandé)
```
- depot-supervision-prod (future)
- depot-supervision-beta (actuel)
- depot-supervision-staging (tests)
```

**Option 2 : Même projet avec RLS strict**
- Utiliser un flag `is_beta` dans profiles
- Isolation données beta/prod via RLS

**Recommandation** : Option 1 pour isolation complète

#### C. Configuration Beta

**Variables Vercel Beta** :
```bash
NEXT_PUBLIC_SUPABASE_URL=https://[beta-project].supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhb...
SUPABASE_SERVICE_ROLE_KEY=eyJhb...

# Optionnel : Flag beta
NEXT_PUBLIC_ENV=beta
```

---

### 3. Préparation Données Beta

#### A. Compte Supplier

```sql
-- Créer compte supplier beta
-- Via Supabase Dashboard → Authentication → Add user
-- Email: supplier@beta.local
-- Password: [généré]
-- Confirm email: true

-- Créer profil admin
INSERT INTO profiles (user_id, role, retailer_id)
VALUES ('[user_id_from_auth]', 'admin', NULL);
```

#### B. Produits Catalogue

```sql
-- Créer produits de base
INSERT INTO products (sku, name, is_active) VALUES
  ('CBD-FLOWER', 'CBD Flower', true),
  ('CBD-RESIN', 'CBD Resin', true),
  ('CBD-OIL', 'CBD Oil 10%', true);
```

#### C. Retailers Beta (5-10 comptes)

**Méthode** : Via UI supplier
1. Login supplier sur beta
2. Créer retailers via `/supplier/retailers`
3. Option "Créer accès login" activée
4. Copier credentials pour chaque retailer
5. Envoyer credentials aux participants beta

**Template email** :
```
Bonjour [Nom Retailer],

Vous êtes invité à tester notre plateforme Depot Supervision en version beta.

Vos identifiants :
- URL : https://beta.depot-supervision.app/login
- Email : [email]
- Mot de passe : [password]

Merci de tester ces fonctionnalités :
1. Consulter votre stock
2. Déclarer vos ventes mensuelles
3. Consulter l'historique (ledger)

Vos retours sont précieux !

Support : [email support]
```

---

## 📊 Monitoring Beta

### A. Logs Serveur

**Vercel Logs** :
```bash
# Temps réel
vercel logs --follow --project depot-supervision

# Filtrer erreurs
vercel logs --project depot-supervision | grep ERROR

# Filtrer debug Auth
vercel logs --project depot-supervision | grep "\[DEBUG\]"
```

**KPIs à surveiller** :
- Nombre `[DEBUG] Creating Auth user` → Créations/jour
- Nombre `[ERROR] Auth user creation failed` → Taux échec
- Temps réponse API `/api/admin/create-retailer`

### B. Supabase Monitoring

**Dashboard Supabase → Analytics** :
- API requests/hour
- Database CPU/Memory
- Auth users created
- RLS policy hits

**Alertes recommandées** :
- CPU > 80% pendant 5 min
- Erreurs API > 5%
- Nouvelles créations Auth = 0 pendant 24h

### C. Métriques Utilisateurs

**Tableau de bord beta** :
```sql
-- Créer view monitoring
CREATE VIEW beta_metrics AS
SELECT
  COUNT(DISTINCT r.id) as total_retailers,
  COUNT(DISTINCT sr.id) as total_sales_reports,
  COUNT(DISTINCT c.id) as total_consignments,
  COUNT(DISTINCT CASE WHEN c.status = 'POSTED' THEN c.id END) as posted_consignments,
  SUM(sm.qty_delta) as total_stock_movements
FROM retailers r
LEFT JOIN sales_reports sr ON sr.retailer_id = r.id
LEFT JOIN consignments c ON c.retailer_id = r.id
LEFT JOIN stock_movements sm ON sm.retailer_id = r.id;
```

**À surveiller** :
- Nombre retailers actifs
- Nombre déclarations/semaine
- Nombre livraisons postées
- Stock moyen par retailer

---

## 🐛 Support Beta

### A. Canaux Support

**Email support beta** : À configurer
- Ex: beta-support@depot-supervision.app
- Réponse sous 24h

**Documentation** :
- Lien vers PRD (simplifié)
- Guide utilisateur retailer
- FAQ

### B. Incidents Communs

#### 1. Login échoue
**Diagnostic** :
```bash
# Vérifier logs
vercel logs | grep "email@retailer.com"

# Vérifier Supabase
# Dashboard → Authentication → Users → Chercher email
```

**Solutions** :
- Compte pas créé → Recréer via UI supplier
- Password oublié → Reset via Supabase Dashboard
- Email non confirmé → Confirmer manuellement

#### 2. Stock incorrect
**Diagnostic** :
```sql
-- Vérifier stock movements
SELECT * FROM stock_movements
WHERE retailer_id = '[retailer_id]'
ORDER BY created_at DESC;

-- Vérifier vue current_stock
SELECT * FROM vw_current_stock
WHERE retailer_id = '[retailer_id]';
```

**Solutions** :
- Livraison non postée → Poster manuellement
- Mouvement manquant → Vérifier RPC logs
- Calcul incorrect → Vérifier vue SQL

#### 3. Erreur création retailer
**Logs à vérifier** :
```bash
[DEBUG] Creating Auth user for email: ...
[ERROR] Auth user creation failed: ...
```

**Solutions** :
- Email déjà utilisé → Changer email
- Permissions insuffisantes → Vérifier service role key
- Supabase down → Vérifier status.supabase.com

---

## 📝 Feedback Beta

### A. Questions Participants

**Form Google Forms** (ou équivalent) :
1. Facilité utilisation (1-5)
2. Bugs rencontrés (description)
3. Fonctionnalités manquantes
4. Suggestions amélioration
5. Prêt à utiliser en production ? (Oui/Non)

**Lien** : À créer et envoyer après 1 semaine

### B. Sessions Observation

**1 session/semaine** :
- Appel Zoom avec 1-2 retailers
- Observer utilisation réelle
- Noter points friction
- Améliorer UX

### C. Analyse Feedback

**Critères validation production** :
- 0 bug bloquant
- > 80% satisfaction
- > 90% taux succès workflows
- Performance OK (< 2s page load)

---

## ✅ Checklist Déploiement

### Avant Déploiement
- [ ] Tag v1.0.1 créé et poussé
- [ ] Release notes finalisées
- [ ] Tests E2E passent
- [ ] Build production OK
- [ ] Logs sécurisés validés

### Déploiement Staging
- [ ] Projet Vercel staging configuré
- [ ] Variables env configurées
- [ ] Base Supabase staging créée
- [ ] Migrations exécutées
- [ ] Seed data chargé
- [ ] Tests staging passent

### Déploiement Beta
- [ ] Projet Vercel beta configuré
- [ ] Base Supabase beta créée
- [ ] Compte supplier créé
- [ ] Produits catalogue ajoutés
- [ ] 5-10 retailers créés
- [ ] Credentials envoyés participants
- [ ] Monitoring configuré
- [ ] Support beta prêt

### Post-Déploiement
- [ ] Logs monitoring actifs
- [ ] Métriques collectées
- [ ] Participants contactés
- [ ] Sessions observation planifiées
- [ ] Feedback form envoyé

---

## 📅 Timeline Beta

### Semaine 1 : Lancement
- Jour 1 : Déploiement + Envoi credentials
- Jour 2-3 : Tests initiaux + Support actif
- Jour 4-5 : Première session observation
- Jour 7 : Point d'étape + metrics

### Semaine 2-3 : Utilisation
- Monitoring continu
- Support réactif (< 24h)
- 1 session observation/semaine
- Collecte bugs/suggestions

### Semaine 4 : Validation
- Form feedback envoyé
- Analyse résultats
- Décision GO/NO-GO production
- Planification v1.0.2 si nécessaire

---

## 🚀 Prochaines Étapes

### Après Beta Réussie
1. **Corrections** : Fix bugs identifiés
2. **Release v1.0.2** : Version stable post-beta
3. **Déploiement Production** : Domaine final
4. **Onboarding** : Retailers production
5. **Monitoring** : Surveillance 24/7

### Si Blockers Beta
1. Identifier root cause
2. Fix + Tests
3. Redéployer staging
4. Re-tester avant nouvelle beta

---

**Validé par** : Tests E2E complets
**Approuvé pour** : Déploiement beta
**Contact** : [Email support]
