param(
  [switch]$SkipTests,
  [switch]$SkipTypeCheck
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$RendererDir = Join-Path $RepoRoot "renderer"
$MainDir = Join-Path $RepoRoot "main"

Write-Host "=== Building Exile 2 Checker ===" -ForegroundColor Cyan

# --- Renderer ---
Push-Location $RendererDir
try {
  if (-not $SkipTypeCheck) {
    Write-Host "`n[1/4] Renderer typecheck..." -ForegroundColor Yellow
    npm run check-types
    if ($LASTEXITCODE -ne 0) { throw "Renderer check-types failed (exit $LASTEXITCODE)." }
  }

  if (-not $SkipTests) {
    Write-Host "`n[2/4] Renderer tests (Parser + Quick Triage + Map Check)..." -ForegroundColor Yellow
    npx vitest run specs/Parser/ src/web/triage-scan/ src/web/map-check/
    if ($LASTEXITCODE -ne 0) { throw "Renderer tests failed (exit $LASTEXITCODE)." }
  }

  Write-Host "`n[3/4] Renderer production build..." -ForegroundColor Yellow
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "Renderer build failed (exit $LASTEXITCODE)." }
}
finally {
  Pop-Location
}

# --- Main ---
Push-Location $MainDir
try {
  if (-not $SkipTypeCheck) {
    Write-Host "`n[4/4] Main typecheck & production build..." -ForegroundColor Yellow
  } else {
    Write-Host "`n[4/4] Main production build..." -ForegroundColor Yellow
  }
  npm run build
  if ($LASTEXITCODE -ne 0) { throw "Main build failed (exit $LASTEXITCODE)." }
}
finally {
  Pop-Location
}

Write-Host "`nBuild completed successfully." -ForegroundColor Green
