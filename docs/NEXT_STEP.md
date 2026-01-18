# Next Steps — Depot Supervision MVP

**Date**: 2026-01-18
**Status**: MVP 95% complete, ready for beta deployment

---

## 🎯 Immediate Actions (Priority 1)

### 1. Créer .env.example avec documentation complète
**Why**: Faciliter l'onboarding de nouveaux développeurs et le déploiement
**Command**:
```bash
cat > .env.example << 'EOF'
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here

# Development
NODE_ENV=development
EOF
```

### 2. Tester le workflow complet end-to-end
**Why**: Valider que tous les parcours utilisateurs fonctionnent en conditions réelles
**Steps**:
```bash
# 1. Démarrer le serveur
npm run dev

# 2. Login en tant que supplier (admin)
# - Créer un retailer avec accès login
# - Créer des produits
# - Créer un consignment DRAFT
# - Poster le consignment
# - Vérifier stock dans /supplier/stocks

# 3. Login en tant que retailer (nouveau compte créé)
# - Vérifier stock reçu dans /retailer/stock
# - Créer un sales_report (déclaration mensuelle)
# - Vérifier stock déduit

# 4. Retour en supplier
# - Vérifier export CSV avec données correctes
# - Tester annulation d'un consignment POSTED
# - Vérifier reversal dans ledger
```

### 3. Archiver les scripts de migration manuelle obsolètes
**Why**: Nettoyer le repo, garder uniquement ce qui est pertinent
**Command**:
```bash
mkdir -p scripts/archive
mv scripts/apply-*.ts scripts/archive/
mv scripts/diagnose-*.ts scripts/archive/
# Garder : seed.ts, rls-tests.ts, cleanup-test-data.ts
```

### 4. Créer un script de setup complet (setup.sh)
**Why**: Automatiser l'installation et la configuration initiale
**Command**:
```bash
cat > setup.sh << 'EOF'
#!/bin/bash
set -e

echo "🚀 Setup Depot Supervision MVP"

# Check prerequisites
command -v node >/dev/null 2>&1 || { echo "❌ Node.js required"; exit 1; }
command -v npm >/dev/null 2>&1 || { echo "❌ npm required"; exit 1; }

# Install dependencies
echo "📦 Installing dependencies..."
npm install

# Check .env.local
if [ ! -f .env.local ]; then
  echo "⚠️  .env.local missing. Copy .env.example and fill values."
  exit 1
fi

# Run migrations (manuel via Supabase dashboard for now)
echo "ℹ️  Apply migrations via Supabase dashboard: supabase/migrations/*.sql"

# Seed database
echo "🌱 Seeding database..."
npm run seed

# Run tests
echo "🧪 Running RLS tests..."
npm run test:rls

# Build
echo "🏗️  Building..."
npm run build

echo "✅ Setup complete! Run 'npm run dev' to start."
EOF

chmod +x setup.sh
```

### 5. Commit et tag version 1.0.0
**Why**: Marquer officiellement la version MVP complete
**Command**:
```bash
git add -A
git commit -m "docs: complete project documentation and status audit

- Add STATUS.md with full project health dashboard
- Add CHANGELOG.md with detailed version history
- Add NEXT_STEP.md with prioritized action items
- Add PRP.md with release plan and DoD
- Update PRD.md to reflect actual implementation
- Update RLS.md v2.0 for ledger system

Co-Authored-By: Claude Code <noreply@anthropic.com>"

git tag -a v1.0.0 -m "MVP Complete - Depot Supervision v1.0.0"
```

---

## 📚 Documentation (Priority 2)

### 6. Créer docs/ARCHITECTURE.md
**Why**: Documenter les choix techniques et l'organisation du code
**Content**:
- Architecture Next.js 15 App Router
- Architecture Supabase (tables, RLS, RPC)
- Système Ledger (stock_movements)
- Flow de données supplier ↔ retailer
- Sécurité et isolation

### 7. Créer docs/USER_GUIDE.md (retailer)
**Why**: Onboarding rapide des buralistes
**Sections**:
- Comment se connecter
- Comment voir son stock
- Comment faire une déclaration mensuelle
- Que faire en cas d'erreur
- Contact support

### 8. Créer docs/ADMIN_GUIDE.md (supplier)
**Why**: Onboarding du fournisseur (admin)
**Sections**:
- Créer des retailers
- Gérer les produits
- Créer des livraisons (consignments)
- Poster/Annuler des livraisons
- Consulter les stocks
- Exporter les données CSV

---

## 🚀 Deployment (Priority 3)

### 9. Déployer sur Vercel
**Why**: Rendre l'app accessible en production
**Command**:
```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel

# Set environment variables in Vercel dashboard
# - NEXT_PUBLIC_SUPABASE_URL
# - NEXT_PUBLIC_SUPABASE_ANON_KEY
# - SUPABASE_SERVICE_ROLE_KEY

# Production deployment
vercel --prod
```

### 10. Configurer Supabase production
**Why**: Séparer dev et prod
**Steps**:
1. Créer nouveau projet Supabase (production)
2. Appliquer toutes les migrations (0001 à 0010)
3. Configurer RLS policies
4. Créer user supplier initial via Supabase Auth Admin
5. Créer profile admin pour ce user
6. Tester seed data en production
7. Mettre à jour .env.local avec prod credentials

---

## ✨ Enhancements (Priority 4)

### 11. Ajouter des tests E2E avec Playwright
**Why**: Automatiser les tests de parcours utilisateurs
**Command**:
```bash
npm install -D @playwright/test
npx playwright install

# Créer tests/e2e/supplier.spec.ts
# Créer tests/e2e/retailer.spec.ts
```

### 12. Ajouter notifications email (Resend ou SendGrid)
**Why**: Alerter retailers des déclarations manquantes
**Features**:
- Email hebdomadaire si déclaration du mois non faite
- Email de confirmation après déclaration
- Email supplier si plusieurs retailers en retard

### 13. Améliorer mobile UX (retailer)
**Why**: Retailers utilisent principalement mobile
**Tasks**:
- Tester sur petits écrans (320px)
- Optimiser formulaires pour touch
- Ajouter PWA manifest (installable)
- Offline detection et retry

### 14. Ajouter graphiques (dashboard supplier)
**Why**: Visualiser tendances stock et ventes
**Tools**: Chart.js ou Recharts
**Graphs**:
- Stock total par produit (bar chart)
- Évolution stock dans le temps (line chart)
- Retailers avec déclarations manquantes (pie chart)

### 15. Ajouter logs d'audit
**Why**: Traçabilité des actions admin
**Implementation**:
- Table `audit_logs(user_id, action, table_name, record_id, timestamp)`
- Trigger sur actions admin critiques (create/delete retailer, post/cancel consignment)
- Page `/supplier/audit` avec filtres

---

## 🔐 Security Hardening (Priority 5)

### 16. Ajouter rate limiting (API routes)
**Why**: Protéger contre brute force et DoS
**Tool**: Upstash Rate Limit ou Vercel KV
**Routes**: `/api/admin/*`

### 17. Ajouter CSRF protection
**Why**: Sécuriser les formulaires
**Implementation**: Next.js middleware avec token CSRF

### 18. Ajouter Content Security Policy
**Why**: Prévenir XSS
**Implementation**: Headers Next.js dans `next.config.js`

---

## 🧪 Testing Improvements (Priority 6)

### 19. Ajouter tests unitaires (Vitest)
**Why**: Tester fonctions utilitaires et helpers
**Command**:
```bash
npm install -D vitest @testing-library/react
# Tests pour src/lib/auth.ts
# Tests pour src/lib/supabaseClient.ts
```

### 20. Ajouter tests d'intégration API routes
**Why**: Tester endpoints admin
**Framework**: Vitest ou Jest
**Tests**:
- POST /api/admin/create-retailer (success + error cases)
- PATCH /api/admin/update-retailer
- DELETE /api/admin/delete-product

---

## 📊 Monitoring (Priority 7)

### 21. Ajouter Sentry (error tracking)
**Why**: Détecter et corriger les erreurs production
**Command**:
```bash
npm install --save @sentry/nextjs
npx @sentry/wizard -i nextjs
```

### 22. Ajouter analytics (Plausible ou Vercel Analytics)
**Why**: Comprendre l'usage de l'app
**Metrics**:
- Pages vues par role
- Taux de complétion déclarations
- Temps moyen sur page sales-report

---

## 🗑️ Cleanup (Priority 8)

### 23. Supprimer tables legacy après migration complète
**Why**: Simplifier le schéma DB
**Steps**:
1. Vérifier que stock_declarations n'est plus utilisée
2. Exporter data legacy en JSON (backup)
3. DROP TABLE stock_declaration_items
4. DROP TABLE stock_declarations
5. Créer migration 0011_drop_legacy_tables.sql

### 24. Nettoyer composants inutilisés
**Why**: Réduire la taille du bundle
**Command**:
```bash
# Identifier composants non importés
npx depcheck
npx unimported
# Supprimer ou archiver
```

---

## 🎓 Nice to Have (Backlog)

- [ ] Multi-langue (FR/EN)
- [ ] Dark mode
- [ ] Export PDF (en plus de CSV)
- [ ] Historique modifications (audit trail UI)
- [ ] Gestion des permissions granulaires (roles custom)
- [ ] API publique REST avec API keys
- [ ] Webhooks pour événements (consignment posted, sales report submitted)
- [ ] Intégration comptabilité (Sage, QuickBooks)

---

## 📋 Commands Quick Reference

```bash
# Development
npm run dev              # Start dev server (port 3000 or next available)
npm run build            # Production build
npm run start            # Start production server

# Database
npm run seed             # Seed database with test data
npm run test:rls         # Run RLS tests (11 tests)

# Testing
npm run test:e2e         # Run E2E tests (à créer)
npm run test:unit        # Run unit tests (à créer)

# Deployment
vercel                   # Deploy to Vercel preview
vercel --prod            # Deploy to production

# Maintenance
npm run cleanup-test     # Clean test data (via script)
```

---

**Maintenu par** : Claude Code (Release Lead)
**Prochaine révision** : Après déploiement beta
