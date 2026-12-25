param(
  [string]$Langs = "en,pt",
  [switch]$SkipGitFetch
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

Push-Location $RepoRoot
try {
  Write-Host "=== Exile 2 Checker — Post-Patch Update Check ===" -ForegroundColor Cyan

  if (-not $SkipGitFetch) {
    Write-Host "`n[1/2] Checking upstream (Kvan7/Exiled-Exchange-2)..." -ForegroundColor Yellow
    $hasUpstream = (git remote) -contains "upstream"
    if (-not $hasUpstream) {
      Write-Warning "No 'upstream' remote configured. Run: git remote add upstream https://github.com/Kvan7/Exiled-Exchange-2.git"
    } else {
      git fetch upstream "+refs/heads/master:refs/remotes/upstream/master" --tags --quiet
      if ($LASTEXITCODE -ne 0) {
        Write-Warning "git fetch upstream master failed (exit $LASTEXITCODE); continuing with local refs."
      }
      git fetch upstream "+refs/heads/dev:refs/remotes/upstream/dev" --quiet
      $hasDevRef = ($LASTEXITCODE -eq 0)

      $branch = git rev-parse --abbrev-ref HEAD
      $headSha = git rev-parse --short HEAD
      Write-Host ("  Local branch : {0} ({1})" -f $branch, $headSha)

      $prevEap = $ErrorActionPreference
      $ErrorActionPreference = "Continue"
      $tag = git describe --tags --abbrev=0 upstream/master 2>$null
      $tagOk = ($LASTEXITCODE -eq 0 -and $tag)
      $ErrorActionPreference = $prevEap
      if ($tagOk) {
        Write-Host ("  Latest tag   : {0}" -f $tag.Trim())
      }

      $aheadMaster = git log HEAD..upstream/master --oneline
      if ($aheadMaster) {
        Write-Host "  New commits on upstream/master:" -ForegroundColor Green
        $aheadMaster | ForEach-Object { Write-Host "    $_" }
      } else {
        Write-Host "  upstream/master: up to date with local HEAD."
      }

      if ($hasDevRef) {
        $aheadDev = git log upstream/master..upstream/dev --oneline
        if ($aheadDev) {
          $devLines = @($aheadDev)
          Write-Host ("  upstream/dev (unreleased): {0} commit(s) ahead of master" -f $devLines.Count)
          $devLines | Select-Object -First 5 | ForEach-Object { Write-Host "    $_" }
        }
      }
    }
  } else {
    Write-Host "`n[1/2] Skipping git fetch (-SkipGitFetch)." -ForegroundColor DarkGray
  }

  Write-Host "`n[2/2] Auditing live PoE2 Trade2 items & stats ($Langs)..." -ForegroundColor Yellow
  python (Join-Path $PSScriptRoot "sync-items.py") --langs $Langs --dry-run --check-stats
  if ($LASTEXITCODE -ne 0) {
    throw "sync-items.py audit failed (exit $LASTEXITCODE)."
  }

  Write-Host "`n=== Next Steps ===" -ForegroundColor Cyan
  Write-Host "  Minor patch (items only) : python .\scripts\sync-items.py --langs $Langs"
  Write-Host "  Upstream release merge   : git merge upstream/master  (keep AppUpdater.ts disabled!)"
  Write-Host "  Rebuild & verify         : .\scripts\build.ps1"
  Write-Host "  Build Windows installer  : .\scripts\build-installer.ps1 -Target nsis"
}
finally {
  Pop-Location
}
