param(
  [ValidateSet("nsis", "portable", "all")]
  [string]$Target = "nsis",
  [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$MainDir = Join-Path $RepoRoot "main"
$BuildScript = Join-Path $PSScriptRoot "build.ps1"

$running = Get-Process -Name "Exile 2 Checker" -ErrorAction SilentlyContinue
if ($running) {
  Write-Warning "Exile 2 Checker is currently running. Close it before running the installer so files aren't locked."
}

if (-not $SkipBuild) {
  & $BuildScript -SkipTests
  if ($LASTEXITCODE -ne 0) { throw "build.ps1 failed (exit $LASTEXITCODE)." }
}

Push-Location $MainDir
try {
  Write-Host "`n=== Packaging Windows target: $Target ===" -ForegroundColor Cyan
  if ($Target -eq "all") {
    npm run package -- --win --publish never
  } else {
    npm run package -- --win $Target --publish never
  }
  if ($LASTEXITCODE -ne 0) { throw "electron-builder failed (exit $LASTEXITCODE)." }

  Write-Host "`nGenerated artifacts in main\dist:" -ForegroundColor Green
  Get-ChildItem (Join-Path $MainDir "dist") -File |
    Where-Object { $_.Extension -in ".exe", ".blockmap" -or $_.Name -eq "latest.yml" } |
    ForEach-Object {
      $mb = [math]::Round($_.Length / 1MB, 2)
      Write-Host ("  - {0} ({1} MB)" -f $_.Name, $mb)
    }
  Write-Host "`nTo publish auto-updates, upload the Setup .exe, .blockmap, and latest.yml to a GitHub Release on Srlimao/exile-2-checker." -ForegroundColor DarkGray
}
finally {
  Pop-Location
}
