param(
  [switch]$Rebuild,
  [switch]$Dev
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$RendererDir = Join-Path $RepoRoot "renderer"
$MainDir = Join-Path $RepoRoot "main"
$BuildScript = Join-Path $PSScriptRoot "build.ps1"

if ($Dev) {
  Write-Host "Dev mode requires two terminals:" -ForegroundColor Cyan
  Write-Host "  Terminal 1: cd `"$RendererDir`"; npm run dev"
  Write-Host "  Terminal 2: cd `"$MainDir`"; npm run dev"
  return
}

if ($Rebuild) {
  & $BuildScript -SkipTests
  if ($LASTEXITCODE -ne 0) { throw "build.ps1 failed (exit $LASTEXITCODE)." }
}

Push-Location $MainDir
try {
  Write-Host "Launching local Exile 2 Checker from main/..." -ForegroundColor Cyan
  npx electron .
  if ($LASTEXITCODE -ne 0) { throw "Electron exited with code $LASTEXITCODE." }
}
finally {
  Pop-Location
}
