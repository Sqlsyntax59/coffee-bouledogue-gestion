#!/bin/bash
# Script pour créer la GitHub Release v1.0.0

# Vérifier si gh est installé
if ! command -v gh &> /dev/null; then
    echo "❌ GitHub CLI (gh) n'est pas installé"
    echo ""
    echo "Installation :"
    echo "  Windows (winget) : winget install --id GitHub.cli"
    echo "  Windows (scoop)  : scoop install gh"
    echo "  macOS           : brew install gh"
    echo "  Linux           : voir https://github.com/cli/cli#installation"
    echo ""
    exit 1
fi

# Authentification (si pas déjà fait)
echo "🔐 Vérification authentification GitHub..."
gh auth status || gh auth login

# Créer la release
echo "🚀 Création de la release v1.0.0..."
gh release create v1.0.0 \
  --title "Depot Supervision MVP v1.0.0 🚀" \
  --notes-file RELEASE_NOTES_v1.0.0.md \
  --latest

echo "✅ Release créée avec succès !"
echo "🔗 https://github.com/Sqlsyntax59/depot-supervision/releases/tag/v1.0.0"
