# Architecture — Systeme de Relances Mensuelles

## Vue d'ensemble

Le systeme envoie un email de rappel aux retailers n'ayant pas soumis leur declaration de ventes pour le mois precedent. Il s'execute via un cron Vercel quotidien, avec gate jour-du-mois.

```
Vercel Cron (06:00 UTC daily)
  |
  v
GET /api/cron/monthly-reminder
  |
  +-- Auth: x-cron-secret header
  +-- Gate: day-of-month == REMINDER_DAY_OF_MONTH (default 4)
  +-- Calcul periode cible (M-1)
  +-- Query retailers manquants
  +-- Pour chaque retailer:
  |     +-- INSERT reminder_logs (idempotence gate)
  |     +-- Si RESEND_API_KEY: envoyer email
  |     +-- Sinon: DRY_RUN
  +-- Log JSON structure
  +-- Return compteurs
```

## Calcul de la periode M-1

```typescript
// Mois courant (0-indexed): getUTCMonth()
// M-1: new Date(Date.UTC(year, month - 1, 1))
// JavaScript normalise: month=-1 → decembre annee precedente
```

| Date d'execution | Periode cible | firstDay | nextMonth |
|---|---|---|---|
| 2026-02-04 | 2026-01 | 2026-01-01 | 2026-02-01 |
| 2026-01-04 | 2025-12 | 2025-12-01 | 2026-01-01 |
| 2026-03-04 | 2026-02 | 2026-02-01 | 2026-03-01 |

## Idempotence

Garantie par contrainte UNIQUE sur `reminder_logs`:

```sql
UNIQUE (retailer_id, period, reminder_type)
```

- 1ere execution : INSERT reussit → email envoye (ou DRY_RUN)
- 2e execution : INSERT echoue (code 23505) → skip
- Resultat : un seul email par retailer par periode par type

## Gate jour-du-mois

Le cron Vercel tourne **tous les jours** a 06:00 UTC (`0 6 * * *`).

La route verifie `new Date().getUTCDate() === REMINDER_DAY_OF_MONTH`.

Pourquoi cette approche :
- Vercel Cron ne supporte pas les expressions avancees (pas de `0 6 4 * *`)
- Le fallback daily + gate est fiable et testable
- Permet de changer le jour sans redeployer (variable d'environnement)

## Mode DRY_RUN

Si `RESEND_API_KEY` est absent :
- Les reminder_logs sont inseres avec `status = 'DRY_RUN'`
- Aucun email n'est envoye
- Le compteur `dry_run` est incremente

Utile pour :
- Tester en local/staging sans envoyer d'emails
- Verifier la logique de detection des retailers manquants

## Detection des retailers manquants

```
retailers (is_active=true)
  MINUS
sales_reports (period_start >= firstDay AND period_start < nextMonth)
  =
retailers sans rapport pour M-1
```

Resolution de l'email : `retailers` → `profiles.user_id` → `auth.users.email` (via Supabase Admin API).

## Gestion des erreurs

- Chaque retailer est traite independamment
- Si l'envoi echoue : `reminder_logs.status` = `FAILED`, `error` = message
- Le batch continue pour les autres retailers
- Le resume final indique : scanned, inserted, sent, dry_run, failed, skipped

## Table reminder_logs

```sql
CREATE TABLE reminder_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_id UUID NOT NULL REFERENCES retailers(id),
  period TEXT NOT NULL,              -- YYYY-MM
  reminder_type TEXT NOT NULL DEFAULT 'MONTHLY_MISSING_REPORT',
  status TEXT NOT NULL DEFAULT 'SENT', -- SENT / DRY_RUN / FAILED
  error TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (retailer_id, period, reminder_type)
);
```

RLS : `is_supplier()` pour SELECT uniquement. Aucune policy ecriture pour `authenticated`. Insertion via `service_role` (bypass RLS).

## Variables d'environnement

| Variable | Requis | Default | Description |
|---|---|---|---|
| `CRON_SECRET` | Oui | — | Secret pour authentifier les appels cron |
| `RESEND_API_KEY` | Non | — | Cle API Resend (absent = DRY_RUN) |
| `REMINDER_FROM_EMAIL` | Non | `Depot Supervision <no-reply@example.com>` | Adresse expediteur |
| `REMINDER_DAY_OF_MONTH` | Non | `4` | Jour du mois pour l'envoi |
| `APP_URL` | Non | `http://localhost:3000` | URL de l'app (pour le CTA email) |
| `SUPABASE_SERVICE_ROLE_KEY` | Oui | — | Cle service role (deja existante) |
| `NEXT_PUBLIC_SUPABASE_URL` | Oui | — | URL Supabase (deja existante) |

## Test local

```bash
# 1. Configurer .env.local
CRON_SECRET=test-secret-123
REMINDER_DAY_OF_MONTH=19   # mettre la date du jour

# 2. Demarrer le serveur
npm run dev

# 3. Declencher
npm run cron:monthly-reminder

# 4. Verifier idempotence (relancer)
npm run cron:monthly-reminder
# → 0 inserted, tous skipped
```
