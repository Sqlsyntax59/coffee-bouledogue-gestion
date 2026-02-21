# Checklist Ops — Pré-déploiement Beta

> Depot Supervision MVP — v1.0.1
> Dernière mise à jour : 2026-02-21

---

## 1. CI GitHub Actions

### Vérification du workflow `.github/workflows/ci.yml`

- [ ] Le workflow se déclenche sur `push` vers `master` ET `pull_request` vers `master`
- [ ] Il utilise Node.js 20 avec cache npm (`actions/setup-node@v4`)
- [ ] Il exécute `npm ci` (installation propre et reproductible)
- [ ] Il exécute `npm run build` avec les env vars Supabase injectées
- [ ] Les env vars utilisent des fallback placeholders (`'https://placeholder.supabase.co'`, `'placeholder-key'`) — pas de leak de secrets
- [ ] Le build passe même sans vrais secrets Supabase (les placeholders suffisent pour le build Next.js)

### Pour activer

Le workflow est déjà en place. Il suffit de pousser sur `master` ou créer une Pull Request ciblant `master` pour déclencher le pipeline.

### Secrets GitHub à configurer (optionnel, pour un vrai build)

| Secret | Description |
|--------|-------------|
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clé anon du projet Supabase |

> Ces secrets sont optionnels : sans eux, le build utilise les placeholders et passe quand même.

---

## 2. Sécurité de la route cron

### Audit de sécurité — `src/app/api/cron/monthly-reminder/route.ts`

- [ ] La route vérifie le header `x-cron-secret` via comparaison length + valeur
- [ ] Retourne HTTP 401 si le secret est absent ou invalide
- [ ] `CRON_SECRET` n'est JAMAIS loggué
- [ ] `SUPABASE_SERVICE_ROLE_KEY` n'est JAMAIS loggué
- [ ] `RESEND_API_KEY` n'est JAMAIS loggué
- [ ] Le log JSON summary ne contient que des données métier (`event`, `period`, `dry_run_mode`, `scanned`, `inserted`, `sent`, `dry_run`, `failed`, `skipped`)
- [ ] Le `service_role` est utilisé uniquement côté serveur (API route, pas exposé au client)
- [ ] Pas de CORS — la route est server-side uniquement
- [ ] Gate jour du mois (`REMINDER_DAY_OF_MONTH`, défaut 4) avec log `cron_skip` si hors jour
- [ ] Idempotence via contrainte UNIQUE sur `reminder_logs` (code `23505` = déjà traité)

### Points d'attention

- La comparaison du secret utilise `secret.length !== cronSecret.length || secret !== cronSecret` — ce n'est pas une comparaison constant-time parfaite (le length check peut leaker la longueur), mais acceptable pour un MVP.
- En production Vercel, le cron est déclenché par le scheduler Vercel (`vercel.json` : schedule `0 6 * * *` = tous les jours à 06:00 UTC).
- Sans `RESEND_API_KEY`, la route passe en mode `DRY_RUN` (pas d'envoi d'email).

### Recommandations futures

- Utiliser `crypto.timingSafeEqual` pour la comparaison de secrets
- Ajouter un rate-limit spécifique à la route cron
- Logger les tentatives d'accès non autorisées (alerting)

---

## 3. Préparation Sentry

### État actuel

- Package `@sentry/nextjs` installé (`^10.39.0`)
- Fichiers de configuration présents :
  - `sentry.client.config.ts` — init conditionnelle sur `NEXT_PUBLIC_SENTRY_DSN`
  - `sentry.server.config.ts` — init conditionnelle sur `SENTRY_DSN || NEXT_PUBLIC_SENTRY_DSN`
  - `sentry.edge.config.ts` — init conditionnelle sur `SENTRY_DSN || NEXT_PUBLIC_SENTRY_DSN`
- `next.config.js` wrappe avec `withSentryConfig` uniquement si un DSN est détecté
- `tracesSampleRate: 0.1` (10% des transactions)
- `replaysOnErrorSampleRate: 1.0` (replay sur erreur, client uniquement)

### Pour activer

1. Créer un projet sur [sentry.io](https://sentry.io)
2. Récupérer le DSN
3. Ajouter les variables d'environnement :

   ```
   SENTRY_DSN=https://xxx@xxx.ingest.sentry.io/xxx
   NEXT_PUBLIC_SENTRY_DSN=https://xxx@xxx.ingest.sentry.io/xxx
   SENTRY_ORG=your-org           # optionnel, pour source maps
   SENTRY_PROJECT=gestionstock   # optionnel, pour source maps
   ```

4. Les ajouter dans :
   - `.env.local` (développement)
   - Variables d'environnement Vercel (production)
   - Secrets GitHub (CI, optionnel)
5. Redémarrer le serveur dev

### Vérification

- **Sans DSN** : Sentry est silencieux, `next.config.js` n'applique pas le wrapper, aucun impact sur l'app
- **Avec DSN** : les erreurs sont capturées et remontées automatiquement

---

## 4. Récapitulatif des variables d'environnement

| Variable | Obligatoire | Où | Usage |
|----------|:-----------:|-----|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | Oui | `.env.local` + Vercel | Connexion Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Oui | `.env.local` + Vercel | Auth publique Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Oui | `.env.local` + Vercel | Admin API (server-side uniquement) |
| `CRON_SECRET` | Oui | `.env.local` + Vercel | Auth route cron |
| `REMINDER_DAY_OF_MONTH` | Non | `.env.local` + Vercel | Jour d'exécution cron (défaut : `4`) |
| `RESEND_API_KEY` | Non | Vercel uniquement | Email (DRY_RUN si absent) |
| `REMINDER_FROM_EMAIL` | Non | Vercel | Expéditeur emails |
| `APP_URL` | Non | Vercel | URL app dans emails (fallback : `NEXT_PUBLIC_SITE_URL`) |
| `SENTRY_DSN` | Non | `.env.local` + Vercel | Error tracking (server + edge) |
| `NEXT_PUBLIC_SENTRY_DSN` | Non | `.env.local` + Vercel | Error tracking (client) |
| `SENTRY_ORG` | Non | Vercel | Source maps Sentry |
| `SENTRY_PROJECT` | Non | Vercel | Source maps Sentry |

---

## 5. Checklist pré-déploiement beta

### Infrastructure

- [ ] CI passe sur `master` (build OK)
- [ ] Secrets GitHub configurés (au minimum les placeholders suffisent)
- [ ] `CRON_SECRET` généré avec une valeur aléatoire longue :
  ```bash
  openssl rand -hex 32
  ```
- [ ] Variables d'environnement Vercel configurées (toutes les "Obligatoire" du tableau ci-dessus)
- [ ] Cron Vercel configuré (`vercel.json` déjà en place : `0 6 * * *`)

### Sécurité

- [ ] `.env.local` est dans `.gitignore` (vérifié : lignes `.env.local` et `.env*.local` présentes)
- [ ] Aucun secret en dur dans le code source
- [ ] `SUPABASE_SERVICE_ROLE_KEY` utilisé uniquement dans les API routes server-side

### Monitoring (optionnel mais recommandé)

- [ ] Sentry activé (`SENTRY_DSN` configuré)
- [ ] Premier test d'erreur vérifié dans le dashboard Sentry

### Vérification `.gitignore`

Le fichier `.gitignore` contient bien les entrées suivantes :
```
.env.local
.env*.local
```

Commande de vérification :
```bash
grep -n ".env" .gitignore
```

Résultat attendu : les fichiers `.env.local` et `.env*.local` sont listés.
