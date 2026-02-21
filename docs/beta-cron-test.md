# Test du Cron Monthly-Reminder en DRY_RUN (Beta)

Procédure de test du cron `monthly-reminder` sur l'environnement beta, sans envoi d'email (mode DRY_RUN).

---

## 1. Pre-requis

| Element | Detail |
|---------|--------|
| `.env.local` | Configure avec `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` |
| Serveur dev | Lance via `npm run dev` |
| Seed beta | Execute via `npm run seed:beta` |
| `RESEND_API_KEY` | **Non defini** dans `.env.local` (force le mode DRY_RUN) |

Verifier que `RESEND_API_KEY` n'est pas present dans `.env.local` :

```bash
grep RESEND_API_KEY .env.local
# Doit retourner vide ou etre commente (#RESEND_API_KEY=...)
```

---

## 2. Configuration pour forcer l'execution

Le cron verifie si le jour actuel correspond a `REMINDER_DAY_OF_MONTH` (defaut : 4).
Cette variable est lue **au demarrage du serveur Next.js** (pas par le script trigger).

**Etapes :**

1. Modifier `.env.local` :

```bash
# Dans .env.local, ajouter ou modifier :
REMINDER_DAY_OF_MONTH=21
# ^ Remplacer 21 par le jour actuel (date du jour de test)
```

2. **Redemarrer le serveur dev** (obligatoire, la variable est lue au chargement du module) :

```bash
# Arreter le serveur en cours (Ctrl+C) puis :
npm run dev
```

3. Executer le cron dans un autre terminal :

```bash
npm run cron:monthly-reminder
```

> **Note** : la syntaxe `REMINDER_DAY_OF_MONTH=21 npm run cron:monthly-reminder` ne fonctionne **pas** car le script `trigger-cron.ts` ne fait qu'appeler la route HTTP. C'est le processus du serveur Next.js qui evalue la variable.

---

## 3. Run 1 — Premier passage

**Commande :**

```bash
npm run cron:monthly-reminder
```

**Resultat attendu :**

```json
{
  "event": "cron_complete",
  "period": "2026-01",
  "dry_run_mode": true,
  "scanned": 1,
  "inserted": 1,
  "sent": 0,
  "dry_run": 1,
  "failed": 0,
  "skipped": 0
}
```

**Explication :**

- `scanned: 1` — Seul **Beta Retailer 3** (R3) n'a pas de `sales_report` pour janvier 2026.
  R1 et R2 ont chacun un report pour M-1 et sont donc exclus.
- `inserted: 1` — Un `reminder_log` est cree pour R3 avec `status = 'DRY_RUN'`.
- `dry_run: 1` — Aucun email envoye (`RESEND_API_KEY` absent).
- `sent: 0`, `failed: 0`, `skipped: 0` — Coherent avec un premier passage en DRY_RUN.

---

## 4. Run 2 — Idempotence

**Meme commande :**

```bash
npm run cron:monthly-reminder
```

**Resultat attendu :**

```json
{
  "event": "cron_complete",
  "period": "2026-01",
  "dry_run_mode": true,
  "scanned": 1,
  "inserted": 0,
  "sent": 0,
  "dry_run": 0,
  "failed": 0,
  "skipped": 1
}
```

**Explication :**

- `scanned: 1` — R3 est toujours detecte comme manquant.
- `inserted: 0` — L'INSERT echoue avec une violation UNIQUE (`23505`) car le reminder existe deja.
- `skipped: 1` — Le doublon est correctement ignore.
- Aucun email, aucune erreur. L'idempotence fonctionne.

---

## 5. Verification SQL

Executer dans le SQL Editor de Supabase (ou via `psql`) :

```sql
-- Verifier les reminder_logs pour la periode M-1
SELECT
  rl.id,
  r.name AS retailer_name,
  rl.period,
  rl.reminder_type,
  rl.status,
  rl.created_at
FROM reminder_logs rl
JOIN retailers r ON r.id = rl.retailer_id
WHERE rl.period = to_char(now() - interval '1 month', 'YYYY-MM')
ORDER BY rl.created_at;
```

**Resultat attendu :**

| retailer_name | period | reminder_type | status |
|---------------|--------|---------------|--------|
| Beta Retailer 3 | 2026-01 | MONTHLY_MISSING_REPORT | DRY_RUN |

Une seule ligne. Aucune entree pour R1 ou R2.

---

## 6. Nettoyage (optionnel)

Pour supprimer les `reminder_logs` de test et pouvoir relancer :

```sql
DELETE FROM reminder_logs
WHERE period = to_char(now() - interval '1 month', 'YYYY-MM')
  AND retailer_id IN (
    SELECT id FROM retailers WHERE name LIKE 'Beta Retailer%'
  );
```

Apres nettoyage, un nouveau Run 1 produira le meme resultat qu'a l'etape 3.

---

## 7. Verification securite

### 7.1 Rejet sans header

```bash
curl -s http://localhost:3000/api/cron/monthly-reminder | jq
```

**Attendu :**

```json
{ "error": "Unauthorized" }
```

Status HTTP : `401`.

### 7.2 Aucun secret dans les logs

Verifier la sortie console du serveur Next.js. Les champs suivants ne doivent **jamais** apparaitre dans les logs :

- `CRON_SECRET`
- `SUPABASE_SERVICE_ROLE_KEY`
- `RESEND_API_KEY`

Le cron ne logge que le JSON summary (champ `event: "cron_complete"` ou `event: "cron_skip"`).

### 7.3 Aucun appel reseau vers Resend

En mode DRY_RUN (`RESEND_API_KEY` absent), la route ne passe **jamais** dans la fonction `sendEmail()`. Le chemin de code saute directement au `continue` apres `counts.dry_run++` (ligne 157 de `route.ts`). Aucune requete HTTP vers `api.resend.com` n'est emise.

Pour confirmer, on peut observer le trafic reseau ou simplement verifier que `dry_run_mode: true` et `sent: 0` dans la reponse.

---

## Resume des validations

| Test | Critere | Resultat attendu |
|------|---------|------------------|
| Run 1 | Detection R3 uniquement | `scanned: 1, inserted: 1, dry_run: 1` |
| Run 2 | Idempotence UNIQUE constraint | `scanned: 1, skipped: 1, inserted: 0` |
| SQL | 1 ligne DRY_RUN pour R3 | Beta Retailer 3, status=DRY_RUN |
| Auth | 401 sans header | `{ "error": "Unauthorized" }` |
| Securite | Pas de secrets dans logs | Aucun secret visible |
| DRY_RUN | Pas d'appel Resend | `sent: 0`, aucune requete sortante |
