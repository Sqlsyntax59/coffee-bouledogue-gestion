# Sauvegarde datée de la base Supabase (Windows / PowerShell).
# L'adresse de connexion est lue dans la variable d'environnement SUPABASE_DB_URL.
# Si elle est absente, le script la demande (saisie masquée, rien n'est enregistré).
# Lancement : powershell -ExecutionPolicy Bypass -File scripts\sauvegarde\sauvegarde-base.ps1

$ErrorActionPreference = 'Stop'

# 1. Trouver pg_dump (dans le PATH ou dans le dossier d'installation de PostgreSQL)
$pgDump = (Get-Command pg_dump -ErrorAction SilentlyContinue).Source
if (-not $pgDump) {
    $pgDump = Get-ChildItem 'C:\Program Files\PostgreSQL\*\bin\pg_dump.exe' -ErrorAction SilentlyContinue |
        Sort-Object { [int]$_.Directory.Parent.Name } -Descending |
        Select-Object -First 1 -ExpandProperty FullName
}
if (-not $pgDump) {
    Write-Host "pg_dump est introuvable. Installez les outils PostgreSQL (voir docs/SAUVEGARDE.md, etape 1)." -ForegroundColor Red
    exit 1
}

# 2. Lire l'adresse de connexion
$dbUrl = $env:SUPABASE_DB_URL
if (-not $dbUrl) {
    $secure = Read-Host "Collez l'adresse de connexion Supabase (elle ne s'affichera pas)" -AsSecureString
    $dbUrl = [System.Net.NetworkCredential]::new('', $secure).Password
}
if (-not $dbUrl -or $dbUrl -notmatch '^postgres(ql)?://') {
    Write-Host "Adresse invalide : elle doit commencer par postgresql://" -ForegroundColor Red
    exit 1
}
if ($dbUrl -match '\[YOUR-PASSWORD\]') {
    Write-Host "Remplacez [YOUR-PASSWORD] par le mot de passe de la base dans l'adresse." -ForegroundColor Red
    exit 1
}

# 3. Préparer le dossier et le nom du fichier daté
$racine = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$dossier = Join-Path $racine 'sauvegardes'
New-Item -ItemType Directory -Force -Path $dossier | Out-Null
$fichier = Join-Path $dossier ("supabase-" + (Get-Date -Format 'yyyy-MM-dd_HH-mm') + ".dump")

# 4. Lancer l'export
Write-Host "Sauvegarde en cours..."
& $pgDump --dbname=$dbUrl --format=custom --no-owner --no-privileges --file=$fichier
if ($LASTEXITCODE -ne 0) {
    if (Test-Path $fichier) { Remove-Item $fichier }
    Write-Host "Echec de la sauvegarde (voir le message ci-dessus et la section Problemes de docs/SAUVEGARDE.md)." -ForegroundColor Red
    exit 1
}

$taille = [math]::Round((Get-Item $fichier).Length / 1KB)
Write-Host "Sauvegarde terminee : $fichier ($taille Ko)" -ForegroundColor Green
