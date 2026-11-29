#!/usr/bin/env bash
# Sauvegarde datée de la base Supabase (Mac / Linux).
# L'adresse de connexion est lue dans la variable d'environnement SUPABASE_DB_URL.
# Si elle est absente, le script la demande (saisie masquée, rien n'est enregistré).
# Lancement : bash scripts/sauvegarde/sauvegarde-base.sh
set -euo pipefail

if ! command -v pg_dump >/dev/null 2>&1; then
  echo "pg_dump est introuvable. Installez les outils PostgreSQL (voir docs/SAUVEGARDE.md, étape 1)." >&2
  exit 1
fi

DB_URL="${SUPABASE_DB_URL:-}"
if [ -z "$DB_URL" ]; then
  read -r -s -p "Collez l'adresse de connexion Supabase (elle ne s'affichera pas) : " DB_URL
  echo
fi
case "$DB_URL" in
  postgres://*|postgresql://*) ;;
  *) echo "Adresse invalide : elle doit commencer par postgresql://" >&2; exit 1 ;;
esac
case "$DB_URL" in
  *"[YOUR-PASSWORD]"*) echo "Remplacez [YOUR-PASSWORD] par le mot de passe de la base dans l'adresse." >&2; exit 1 ;;
esac

RACINE="$(cd "$(dirname "$0")/../.." && pwd)"
DOSSIER="$RACINE/sauvegardes"
mkdir -p "$DOSSIER"
FICHIER="$DOSSIER/supabase-$(date +%Y-%m-%d_%H-%M).dump"

echo "Sauvegarde en cours..."
if ! pg_dump --dbname="$DB_URL" --format=custom --no-owner --no-privileges --file="$FICHIER"; then
  rm -f "$FICHIER"
  echo "Échec de la sauvegarde (voir le message ci-dessus et la section Problèmes de docs/SAUVEGARDE.md)." >&2
  exit 1
fi

echo "Sauvegarde terminée : $FICHIER ($(du -h "$FICHIER" | cut -f1))"
