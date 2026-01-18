# rules.md

> Politiques sécurité, accès, structure repo

## Sécurité
- Pas de secrets dans outputs
- Pas de logs avec données sensibles
- Pas de commande destructive sans validation

## Accès
- Lecture • `/` OK
- Écriture • uniquement dans `scripts/`, `supabase/`, `tests/` (quand créé)
- Édition fichiers sensibles (`.env`, `package.json`) = sur validation humaine

## Structure
- Ne pas déplacer fichiers
- Création uniquement dans structure existante
- Dossiers verrouillés : `docs/`, `.claude/`

## Interdits
- Refacto global
- Maj dépendances critiques
- Commit direct sur `main`
