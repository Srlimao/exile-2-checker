# ![Perfect Jewelers Orb](./renderer/public/images/jeweler.png) Exile 2 Checker

**Exile 2 Checker** is a Path of Exile 2 overlay fork of [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) (originally forked from [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade)).

Repository: <https://github.com/Srlimao/exile-2-checker>

## What's Added in This Fork

- **Quick Triage Scanner (`CHECK` / `CRAFT` / `SELL` / `UNID`)**: Calibratable affix-tier gate with presets (`Strict 2× T1`, `Balanced 2× T1–T2`, `League Start 2× T1–T3`), editable per-slot wanted-mod rules, chase T1 override, open-affix / fractured crafting detection, and a **Live Gate Tester**.
- **Two Trigger Modes**:
  - **Auto Checker Toggle** (default `Ctrl + Alt + F`): continuously checks hovered gear & Waystones until toggled off or you press **`Esc`** in PoE2. Supports Hideout auto-arm/disarm via `Client.txt` and Gamepad auto-polling (`Ctrl + C`) with configurable **Pinned HUD** placement (`Auto`, `Pinned HUD`, `Follow Cursor`, anchors, custom X%/Y%).
  - **Hold Checker** (default **`Alt`**): hold a single key to run one check on the hovered item or Waystone and keep the badge visible until released. Suppresses the default Alt-hide while bound to `Alt`.
- **Integrated Waystone / Map Check**: Reuses your existing **Map Check** profile (`I`/`II`/`III`) and Danger (red skull) / Warning (orange triangle) / Safe (green check) icons automatically on Waystones.
- **Instant poe.ninja Snapshot Prices**: Shows cached in-memory **poe.ninja** prices (unit price, stack total, and 7-day trend) directly on the Quick Triage badge for **Currency, Essences, Runes, Soul Cores, Idols, Omens, Fragments, Reliquary Keys, Tablets, Gems, and identified Uniques** — **0 GGG API calls** and no `"Retry after X seconds"` rate-limit errors.
- **Signed-Placeholder Parser Fix (`+#` / `-#`)**: Fixes **158 PT** (including **12 Waystone AreaMods** such as `-36% de recuperação de vida e de escudo de energia`) and **26 EN** modifiers that previously failed to parse as *Not recognized modifier*.
- **Auto-Update via `Srlimao/exile-2-checker` Releases**: `electron-updater` is explicitly pinned to <https://github.com/Srlimao/exile-2-checker/releases> (never upstream `Kvan7/Exiled-Exchange-2`), with automatic one-time settings migration from `%APPDATA%\exiled-exchange-2` to `%APPDATA%\exile-2-checker`.
- **Patch Item Sync**: Zero-dependency Python script (`scripts/sync-items.py`) to keep `items.ndjson` and binary lookup indexes current with the live PoE2 Trade2 API.

## Scripts & Build Quick Reference (PowerShell)

| Task | Command | Notes |
| --- | --- | --- |
| Check post-patch updates | `.\scripts\check-updates.ps1` | Fetches `upstream` (`master`/`dev`/tags) + runs `sync-items.py --dry-run --check-stats`. (`-Langs all`, `-SkipGitFetch` supported.) |
| Dry-run patch item sync | `python .\scripts\sync-items.py --langs en,pt --dry-run` | Shows stubs removed, renames, and missing items without writing. |
| Sync patch items (`en`, `pt`) | `python .\scripts\sync-items.py --langs en,pt` | Updates `items.ndjson` and rebuilds `*.index.bin`. Add `--check-stats` to audit `stats.ndjson`. |
| Sync all supported locales | `python .\scripts\sync-items.py --langs all` | Syncs all 9 Trade2 locales. |
| Typecheck + tests + build | `.\scripts\build.ps1` | Runs renderer typecheck, parser + triage tests, renderer build, and main build. (`-SkipTests`, `-SkipTypeCheck` supported.) |
| Build Windows installer | `.\scripts\build-installer.ps1` | Outputs `main\dist\Exile 2 Checker Setup <ver>.exe`, `.blockmap`, and `latest.yml`. Use `-Target portable` or `-Target all` for portable/both. |
| Run local build | `.\scripts\run-local.ps1` | Launches `npx electron .` from `main/`. Add `-Rebuild` to build first, or `-Dev` for dev commands. |

> **Tip**: Close Exile 2 Checker before running the installer so files under `%LOCALAPPDATA%\Programs\Exile 2 Checker` aren't locked. Your settings, Map Check profiles, and Quick Triage rules live in `%APPDATA%\exile-2-checker` (automatically copied once from `%APPDATA%\exiled-exchange-2` on first launch) and are preserved on reinstall.

## Publishing a Release (Auto-Update)

Releases are **fully automated** via GitHub Actions (`.github/workflows/main.yml`) on every push to `master` using **Conventional Commits** auto-versioning:

- `feat!:` or `BREAKING CHANGE:` → **major** bump
- `feat:` (or `feat(scope):`) → **minor** bump
- `fix:`, `chore:`, `refactor:`, or other commits → **patch** bump

Each release run automatically bumps `main/package.json` & `main/package-lock.json`, commits `chore(release): v<version> [skip ci]` and tags `v<version>`, runs tests/lint/typecheck, builds the Windows artifacts (`Exile-2-Checker-Setup-<version>.exe`, `.blockmap`, `latest.yml`, and Portable `.exe`), and publishes the GitHub Release on `Srlimao/exile-2-checker`.

- **Manual trigger / override**: Run **Actions → Build & Release → Run workflow** and choose `bump` (`auto`, `patch`, `minor`, or `major`).
- **Local testing**: Run `.\scripts\build-installer.ps1 -Target all` to generate Windows installers locally in `main\dist` without publishing.
- Installed copies automatically detect and download new releases on startup and every 16 hours.

## Updating After a PoE2 Game Patch

### Path A — Minor Patch / Hotfix (New Items, Uniques & Renames)
```powershell
.\scripts\check-updates.ps1
python .\scripts\sync-items.py --langs en,pt
.\scripts\build.ps1
.\scripts\build-installer.ps1 -Target nsis
```

### Path B — Major League / Upstream Exiled Exchange 2 Update (New Mods, Affixes & Client Strings)
`sync-items.py` keeps `items.ndjson` current and audits `stats.ndjson`, while brand-new modifiers (`stats.ndjson`) and UI strings (`client_strings.js`) come from merging `upstream/master` (once Kvan7 releases an update) or running `dataParser/` with `pathofexile-dat`.

```powershell
git fetch upstream --tags
git log HEAD..upstream/master --oneline
git merge upstream/master
python .\scripts\sync-items.py --langs en,pt --check-stats
.\scripts\build.ps1
.\scripts\build-installer.ps1 -Target nsis
```

When resolving merge conflicts with `upstream/master`, check these hotspots:
- **`main/src/AppUpdater.ts` & `main/electron-builder.yml`**: keep the GitHub auto-update feed pinned to `Srlimao/exile-2-checker` (never revert to `Kvan7/Exiled-Exchange-2`).
- **`renderer/src/web/Config.ts`**: preserve `configVersion` migrations (currently `v42`) and bump cleanly if upstream also bumped `configVersion`.
- **`renderer/src/parser/stat-translations.ts`**: preserve Pass 2 signed-placeholder matching (`+#` / `-#`).
- **`main/src/main.ts` & `main/src/windowing/OverlayVisibility.ts`**: preserve `setSuppressAltHide()` wiring.
- **`renderer/src/web/settings/hotkeys.vue` & `renderer/public/data/en/app_i18n.json`**: preserve the `triage_scan` hotkey group and translations.

---

## Upstream Attribution (Exiled Exchange 2)

This project is based on [Kvan7/Exiled-Exchange-2](https://github.com/Kvan7/Exiled-Exchange-2) (v1.0.104).

The ONLY official upstream Exiled Exchange 2 download sites are <https://kvan7.github.io/Exiled-Exchange-2/download> or <https://github.com/Kvan7/Exiled-Exchange-2/releases>.

### Moving from POE1/Awakened PoE Trade

1. Install and launch the app once.
2. Launch PoE2 to generate correct files.
3. Quit PoE2 and the overlay after seeing the loaded banner popup.
4. Copy `apt-data` from `%APPDATA%\awakened-poe-trade` to `%APPDATA%\exiled-exchange-2` to copy your previous settings:
   - `%APPDATA%\exiled-exchange-2\apt-data\config.json`
5. Edit `config.json` and change `"windowTitle": "Path of Exile"` to `"windowTitle": "Path of Exile 2"`.
6. Restart the overlay and PoE2.

### FAQ

<https://kvan7.github.io/Exiled-Exchange-2/faq>

### Tool Showcase

| Gem                                                | Rare                                                 | Unique                                                   | Currency                                                     |
| -------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------ |
| ![Gem Check](./docs/reference-images/GemCheck.png) | ![Rare Check](./docs/reference-images/RareCheck.png) | ![Unique Check](./docs/reference-images/UniqueCheck.png) | ![Currency Check](./docs/reference-images/CurrencyCheck.png) |

### Development

See [DEVELOPING.md](./DEVELOPING.md).

### Acknowledgments

- [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2)
- [awakened-poe-trade](https://github.com/SnosMe/awakened-poe-trade)
- [libuiohook](https://github.com/kwhat/libuiohook)
- [RePoE](https://github.com/brather1ng/RePoE)
- [poeprices.info](https://www.poeprices.info/)
- [poe.ninja](https://poe.ninja/)
