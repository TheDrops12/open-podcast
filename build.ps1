# Construye el instalador de Open Podcast para Windows.
#   powershell -ExecutionPolicy Bypass -File build.ps1            (las dos ediciones + sus instaladores)
#   powershell -ExecutionPolicy Bypass -File build.ps1 -Only cuda (solo una edición, sin instalador)
# Requisitos: .venv (CUDA) y .venv-dml (DirectML) creados según el README, e Inno Setup 6.
param([ValidateSet("", "cuda", "directml")][string]$Only = "")
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot
$pkg = Join-Path $root "packaging"
Set-Location $root

# 1. Modelos de IA (para que la app no descargue nada) -------------------------------
$models = Join-Path $pkg "models"
$df = Join-Path $env:LOCALAPPDATA "DeepFilterNet\DeepFilterNet\Cache\DeepFilterNet3"
$hf = Join-Path $env:USERPROFILE ".cache\huggingface\hub\models--adefossez--HTDemucs"
if (-not (Test-Path $df) -or -not (Test-Path $hf)) { throw "Faltan los modelos en caché: procesa un audio una vez con la app en modo desarrollo." }
New-Item -ItemType Directory -Force "$models\DeepFilterNet3\checkpoints", "$models\hf" | Out-Null
Copy-Item "$df\config.ini" "$models\DeepFilterNet3\" -Force
Copy-Item "$df\checkpoints\*" "$models\DeepFilterNet3\checkpoints\" -Force
robocopy $hf "$models\hf\models--adefossez--HTDemucs" /E /NFL /NDL /NJH /NJS | Out-Null

# 2. ffmpeg ------------------------------------------------------------------------
$bin = Join-Path $pkg "bin"
New-Item -ItemType Directory -Force $bin | Out-Null
$ff = (Get-Command ffmpeg -ErrorAction Stop).Source
Copy-Item $ff, (Join-Path (Split-Path $ff) "ffprobe.exe") $bin -Force

# 3. Icono -------------------------------------------------------------------------
& "$root\.venv\Scripts\python.exe" "$pkg\make_icon.py"

# 4. Ediciones ---------------------------------------------------------------------
$editions = @{ cuda = ".venv"; directml = ".venv-dml" }
foreach ($ed in $editions.Keys) {
    if ($Only -and $Only -ne $ed) { continue }
    Write-Host "`n=== Edición $ed ===" -ForegroundColor Cyan
    $env:OPENPODCAST_EDITION = $ed
    & "$root\$($editions[$ed])\Scripts\python.exe" -m PyInstaller "$pkg\open_podcast.spec" --noconfirm --clean `
        --distpath "$root\dist\$ed" --workpath "$root\build\$ed"
    if ($LASTEXITCODE) { throw "PyInstaller falló en la edición $ed" }
}

# 5. Instalador --------------------------------------------------------------------
if (-not $Only) {
    $iscc = @("$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe", "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe") |
        Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $iscc) { throw "No se encontró Inno Setup 6 (winget install JRSoftware.InnoSetup)" }
    foreach ($ed in $editions.Keys) {
        & $iscc "/DEdition=$ed" "$pkg\installer.iss"
        if ($LASTEXITCODE) { throw "Inno Setup falló en la edición $ed" }
    }
    Write-Host "`nInstalador listo en: $root\dist\installer" -ForegroundColor Green
}
