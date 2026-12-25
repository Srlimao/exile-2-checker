#!/usr/bin/env python3
"""Zero-dependency PoE2 patch item sync & audit tool for Exiled Exchange 2.

Fetches live items/static metadata from the official PoE2 Trade2 API, removes
nameless UNIQUE stubs, updates renamed localized items, adds missing base items,
gems, uniques (including Runemastered/Runeforged variants), and static-only
entries, and rebuilds renderer binary lookup indexes.

Usage:
  python scripts/sync-items.py --langs en,pt --dry-run
  python scripts/sync-items.py --langs en,pt
  python scripts/sync-items.py --langs all --check-stats
"""

from __future__ import annotations

import argparse
import difflib
import json
import subprocess
import sys
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "renderer" / "public" / "data"
MAKE_INDEX_SCRIPT = REPO_ROOT / "renderer" / "src" / "assets" / "make-index-files.mjs"

LANG_URLS: dict[str, str] = {
    "en": "https://www.pathofexile.com",
    "pt": "https://br.pathofexile.com",
    "ru": "https://ru.pathofexile.com",
    "ko": "https://poe.game.daum.net",
    "cmn-Hant": "https://pathofexile.tw",
    "ja": "https://jp.pathofexile.com",
    "de": "https://de.pathofexile.com",
    "es": "https://es.pathofexile.com",
    "fr": "https://fr.pathofexile.com",
}

EXCLUDED_STATIC_SUBSTRINGS = (
    "precursor-tablet",
    "idol-of-estazunti",
    "gaze",
    "waystone",
)

VARIANT_PREFIXES: tuple[tuple[str, str], ...] = (
    ("Runemastered ", "runeforged"),
    ("Runeforged ", "runeforged"),
    ("Enriched ", "enriched"),
)

IMAGE_PREFIX = "https://web.poecdn.com"


def fetch_json(url: str) -> dict[str, Any]:
    req = urllib.request.Request(
        url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def load_ndjson(path: Path) -> list[dict[str, Any]]:
    with path.open("r", encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def save_ndjson(path: Path, records: list[dict[str, Any]]) -> None:
    with path.open("w", encoding="utf-8", newline="\n") as f:
        for rec in records:
            f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def infer_category(group_id: str, ref_name: str, static_group: str | None) -> str:
    lower = ref_name.lower()
    if static_group in ("Runes", "Idols") or (
        static_group is not None and lower.endswith(" idol")
    ):
        return "SoulCore"
    if static_group == "Fragments" and "reliquary key" in lower:
        return "VaultKey"
    if static_group is not None:
        return "Currency"

    if group_id == "accessory":
        if "amulet" in lower:
            return "Amulet"
        if "ring" in lower:
            return "Ring"
        if "belt" in lower:
            return "Belt"
    if group_id == "armour":
        if "buckler" in lower:
            return "Buckler"
        if "shield" in lower:
            return "Shield"
        if "focus" in lower:
            return "Focus"
        if any(k in lower for k in ("boots", "greaves", "shoes", "sabatons", "slippers")):
            return "Boots"
        if any(k in lower for k in ("gloves", "gauntlets", "mitts", "wraps", "bracers")):
            return "Gloves"
        if any(k in lower for k in ("helm", "mask", "crown", "hood", "cap", "circlet", "visage", "sallet")):
            return "Helmet"
        return "Body Armour"
    if group_id == "weapon":
        if "crossbow" in lower:
            return "Crossbow"
        if "bow" in lower:
            return "Bow"
        if "quarterstaff" in lower or "warstaff" in lower:
            return "Warstaff"
        if "staff" in lower:
            return "Staff"
        if "wand" in lower:
            return "Wand"
        if "sceptre" in lower:
            return "Sceptre"
        if "dagger" in lower or "knife" in lower or "shank" in lower or "stiletto" in lower:
            return "Dagger"
        if "spear" in lower or "javelin" in lower:
            return "Spear"
        if "talisman" in lower:
            return "Talisman"
        if "flail" in lower:
            return "Flail"
        if "trap" in lower:
            return "Trap"
        if "sledge" in lower or "maul" in lower or "hammer" in lower or "mace" in lower or "club" in lower:
            return "One Hand Mace"
        if "sword" in lower or "blade" in lower:
            return "One Hand Sword"
        if "axe" in lower:
            return "One Hand Axe"
        return "One Hand Sword"
    if group_id == "map":
        if "tablet" in lower:
            return "TowerAugment"
        return "Map"
    if group_id == "gem":
        return "Support Skill Gem"
    if group_id == "flask":
        return "Flask"
    if group_id == "jewel":
        return "Jewel"
    return "Currency"


def infer_static_tags(static_group: str, ref_name: str) -> list[str]:
    lower = ref_name.lower()
    if static_group == "Essences":
        return ["essence"]
    if static_group == "Runes":
        if lower.startswith("lesser "):
            return ["rune", "rune_lesser"]
        if lower.startswith("greater "):
            return ["rune", "rune_greater"]
        if lower.startswith("perfect "):
            return ["rune", "rune_perfect"]
        return ["rune", "rune_normal"]
    if static_group == "Idols" or lower.endswith(" idol"):
        return ["idol", "sacred_idol"]
    if static_group == "Fragments" and "reliquary key" in lower:
        return ["fake_currency"]
    return []


def infer_dimensions_from_icon(image: str | None) -> tuple[int, int]:
    if image and "_2x2" in image:
        return (2, 2)
    return (1, 1)


def normalize_trade_tag(tag: str | None) -> str | None:
    if not tag or tag == "sep":
        return None
    if any(sub in tag for sub in EXCLUDED_STATIC_SUBSTRINGS):
        return None
    return tag


def build_static_maps(
    en_static: dict[str, Any], loc_static: dict[str, Any]
) -> tuple[dict[str, dict[str, Any]], dict[str, str], dict[str, dict[str, Any]]]:
    en_by_id: dict[str, dict[str, Any]] = {}
    en_by_text: dict[str, dict[str, Any]] = {}
    loc_name_by_id: dict[str, str] = {}

    for grp in en_static["result"]:
        gid = grp["id"]
        for entry in grp["entries"]:
            tid = entry.get("id")
            if not tid or tid == "sep":
                continue
            info = {
                "group": gid,
                "id": tid,
                "text": entry.get("text") or "",
                "image": entry.get("image"),
            }
            en_by_id[tid] = info
            if info["text"]:
                en_by_text[info["text"]] = info

    for grp in loc_static["result"]:
        for entry in grp["entries"]:
            tid = entry.get("id")
            if not tid or tid == "sep":
                continue
            txt = entry.get("text") or ""
            if txt:
                loc_name_by_id[tid] = txt

    return en_by_id, loc_name_by_id, en_by_text


def _entry_key(entry: dict[str, Any]) -> str:
    return entry.get("name") or entry.get("type") or entry.get("text") or ""


def _build_aligned_non_unique_map(
    en_entries: list[dict[str, Any]],
    loc_entries: list[dict[str, Any]],
    ns: str,
    known_en_to_loc: dict[tuple[str, str], str],
    lang: str,
) -> tuple[dict[str, str], list[str]]:
    """Map EN non-unique refName -> localized name inside a single Trade2 group."""
    warnings: list[str] = []
    if lang == "en":
        return {_entry_key(e): _entry_key(e) for e in en_entries}, warnings

    en_names = [_entry_key(e) for e in en_entries]
    loc_names = [_entry_key(e) for e in loc_entries]

    if len(en_names) == len(loc_names):
        return {en_n: loc_n for en_n, loc_n in zip(en_names, loc_names)}, warnings

    # Lengths differ (e.g., localized name deduplication). Align via known anchors.
    loc_index_by_name: dict[str, list[int]] = {}
    for idx, ln in enumerate(loc_names):
        loc_index_by_name.setdefault(ln, []).append(idx)

    # First pass: locate monotonic anchor indices for known EN items in loc_names.
    anchors: list[tuple[int, int]] = []
    last_loc = -1
    for en_idx, en_name in enumerate(en_names):
        known = known_en_to_loc.get((ns, en_name))
        if not known:
            continue
        candidates = [i for i in loc_index_by_name.get(known, []) if i > last_loc]
        if len(candidates) == 1:
            anchors.append((en_idx, candidates[0]))
            last_loc = candidates[0]
        elif candidates and candidates[0] - last_loc <= 3:
            anchors.append((en_idx, candidates[0]))
            last_loc = candidates[0]

    mapping: dict[str, str] = {}
    # Seed from known translations that actually appear in live loc_names.
    loc_name_set = set(loc_names)
    for en_name in en_names:
        known = known_en_to_loc.get((ns, en_name))
        if known and known in loc_name_set:
            mapping[en_name] = known

    # Fill gaps between anchors using exact index parity or SequenceMatcher.
    boundaries = [(-1, -1), *anchors, (len(en_names), len(loc_names))]
    for (en_a, loc_a), (en_b, loc_b) in zip(boundaries, boundaries[1:]):
        en_gap = en_names[en_a + 1 : en_b]
        loc_gap = loc_names[loc_a + 1 : loc_b]
        if not en_gap:
            continue
        if len(en_gap) == len(loc_gap):
            for en_n, loc_n in zip(en_gap, loc_gap):
                mapping.setdefault(en_n, loc_n)
        elif loc_gap:
            # Try to match any unmapped item whose known translation sits in loc_gap.
            # Otherwise record a warning so dry-run surfaces ambiguous gaps.
            unresolved = [n for n in en_gap if n not in mapping]
            if unresolved:
                # If all localized items in gap minus known ones equal unresolved count, pair in order.
                used_loc = {mapping[n] for n in en_gap if n in mapping}
                rem_loc = [ln for ln in loc_gap if ln not in used_loc]
                if len(unresolved) == len(rem_loc):
                    for en_n, loc_n in zip(unresolved, rem_loc):
                        mapping[en_n] = loc_n
                else:
                    # Keep safe fallback using known anchor or EN name if truly ambiguous.
                    sm = difflib.SequenceMatcher(
                        None,
                        [known_en_to_loc.get((ns, n), n) for n in unresolved],
                        rem_loc,
                    )
                    for tag, i1, i2, j1, j2 in sm.get_opcodes():
                        if tag == "equal" or (i2 - i1 == j2 - j1):
                            for en_n, loc_n in zip(
                                unresolved[i1:i2], rem_loc[j1:j2]
                            ):
                                mapping[en_n] = loc_n
                        else:
                            for en_n in unresolved[i1:i2]:
                                if en_n not in mapping:
                                    warnings.append(
                                        f"Ambiguous gap in {ns} for {en_n!r} "
                                        f"(en_gap={unresolved[i1:i2]}, loc_gap={rem_loc[j1:j2]})"
                                    )

    return mapping, warnings


def build_trade_mappings(
    en_items: dict[str, Any],
    loc_items: dict[str, Any],
    en_static: dict[str, Any],
    loc_static: dict[str, Any],
    loc_existing: list[dict[str, Any]],
    lang: str,
) -> tuple[
    dict[tuple[str, str], str],
    dict[str, str],
    dict[tuple[str, str], str],
    set[str],
    list[str],
]:
    """Return (non_uniq_map[(ns,en_ref)]->loc, static_name_by_en, uniq_map[(en_name,en_base)]->loc, live_loc_names, warnings)."""
    en_st_by_id, loc_st_by_id, _ = build_static_maps(en_static, loc_static)
    static_en_to_loc: dict[str, str] = {}
    for tid, info in en_st_by_id.items():
        if lang == "en":
            static_en_to_loc[info["text"]] = info["text"]
        elif tid in loc_st_by_id:
            static_en_to_loc[info["text"]] = loc_st_by_id[tid]

    known_en_to_loc: dict[tuple[str, str], str] = {}
    for rec in loc_existing:
        ref = rec.get("refName")
        name = rec.get("name")
        ns = rec.get("namespace")
        if ref and name and ns in ("ITEM", "GEM"):
            known_en_to_loc.setdefault((ns, ref), name)

    non_uniq_map: dict[tuple[str, str], str] = {}
    uniq_map: dict[tuple[str, str], str] = {}
    live_loc_names: set[str] = set()
    warnings: list[str] = []

    loc_groups = {g["id"]: g for g in loc_items["result"]}
    for g_en in en_items["result"]:
        gid = g_en["id"]
        g_loc = loc_groups.get(gid)
        if not g_loc:
            continue

        en_uniques = [e for e in g_en["entries"] if (e.get("flags") or {}).get("unique")]
        loc_uniques = [e for e in g_loc["entries"] if (e.get("flags") or {}).get("unique")]
        en_non_u = [e for e in g_en["entries"] if not (e.get("flags") or {}).get("unique")]
        loc_non_u = [e for e in g_loc["entries"] if not (e.get("flags") or {}).get("unique")]

        for e in g_loc["entries"]:
            n = _entry_key(e)
            if n:
                live_loc_names.add(n)

        if len(en_uniques) == len(loc_uniques):
            for e_en, e_loc in zip(en_uniques, loc_uniques):
                pair = (e_en.get("name") or "", e_en.get("type") or "")
                uniq_map[pair] = e_loc.get("name") or pair[0]
        else:
            warnings.append(
                f"Unique count mismatch in {gid}: EN={len(en_uniques)} vs {lang}={len(loc_uniques)}"
            )

        ns = "GEM" if gid == "gem" else "ITEM"
        group_map, group_warns = _build_aligned_non_unique_map(
            en_non_u, loc_non_u, ns, known_en_to_loc, lang
        )
        warnings.extend(group_warns)
        for en_ref, loc_name in group_map.items():
            non_uniq_map[(ns, en_ref)] = loc_name

    # Overlay exact static matches (100% reliable via id).
    for en_txt, loc_txt in static_en_to_loc.items():
        non_uniq_map[("ITEM", en_txt)] = loc_txt
        live_loc_names.add(loc_txt)

    return non_uniq_map, static_en_to_loc, uniq_map, live_loc_names, warnings


def derive_variant_template(
    ref_name: str,
    en_base_lookup: dict[str, dict[str, Any]],
) -> dict[str, Any] | None:
    for prefix, tag in VARIANT_PREFIXES:
        if ref_name.startswith(prefix):
            base_ref = ref_name[len(prefix) :]
            base = en_base_lookup.get(base_ref)
            if base:
                tags = list(base.get("tags") or [])
                if tag not in tags:
                    tags.append(tag)
                return {
                    "icon": base.get("icon") or "%NOT_FOUND%",
                    "tags": tags,
                    "craftable": dict(base["craftable"]) if "craftable" in base else None,
                    "w": base.get("w", 1),
                    "h": base.get("h", 1),
                }
    return None


def insert_uniques_contiguously(
    records: list[dict[str, Any]], new_uniques: list[dict[str, Any]]
) -> list[dict[str, Any]]:
    """Insert new UNIQUE records directly beside any existing same-refName sibling."""
    if not new_uniques:
        return records

    grouped: dict[str, list[dict[str, Any]]] = {}
    for rec in new_uniques:
        grouped.setdefault(rec["refName"], []).append(rec)

    out = list(records)
    appended_groups: list[dict[str, Any]] = []

    for ref_name, group_recs in grouped.items():
        last_idx = -1
        for i, rec in enumerate(out):
            if rec.get("namespace") == "UNIQUE" and rec.get("refName") == ref_name:
                last_idx = i
        if last_idx >= 0:
            out[last_idx + 1 : last_idx + 1] = group_recs
        else:
            appended_groups.extend(group_recs)

    out.extend(appended_groups)
    return out


def sync_language(
    lang: str,
    en_items: dict[str, Any],
    en_static: dict[str, Any],
    en_base_records: list[dict[str, Any]],
    dry_run: bool,
) -> dict[str, Any]:
    lang_path = DATA_DIR / lang / "items.ndjson"
    if not lang_path.exists():
        raise FileNotFoundError(f"Missing {lang_path}")

    base_url = LANG_URLS[lang]
    if lang == "en":
        loc_items, loc_static = en_items, en_static
    else:
        loc_items = fetch_json(f"{base_url}/api/trade2/data/items")
        loc_static = fetch_json(f"{base_url}/api/trade2/data/static")

    en_st_by_id, _, en_st_by_text = build_static_maps(en_static, loc_static)
    raw_records = load_ndjson(lang_path)

    # 1. Remove nameless UNIQUE stubs
    cleaned: list[dict[str, Any]] = []
    removed_stubs = 0
    for rec in raw_records:
        if rec.get("namespace") == "UNIQUE" and not rec.get("refName"):
            removed_stubs += 1
            continue
        cleaned.append(rec)

    # Build lookup tables from EN baseline (will be extended as we add EN bases)
    en_base_lookup: dict[str, dict[str, Any]] = {}
    en_uniq_icon: dict[str, str] = {}
    for rec in en_base_records:
        ref = rec.get("refName")
        if not ref:
            continue
        if rec.get("namespace") == "ITEM":
            en_base_lookup.setdefault(ref, rec)
        elif rec.get("namespace") == "UNIQUE" and rec.get("icon") and rec["icon"] != "%NOT_FOUND%":
            en_uniq_icon.setdefault(ref, rec["icon"])

    non_uniq_map, static_en_to_loc, uniq_map, live_loc_names, warnings = build_trade_mappings(
        en_items, loc_items, en_static, loc_static, cleaned, lang
    )

    # 2. Rename existing localized items when old name disappeared from live API
    renamed: list[tuple[str, str, str, str]] = []
    if lang != "en":
        # Guard against mapping collisions (two distinct EN refs sharing one loc name)
        loc_ref_counts: dict[tuple[str, str], int] = {}
        for (ns, _ref), loc_n in non_uniq_map.items():
            loc_ref_counts[(ns, loc_n)] = loc_ref_counts.get((ns, loc_n), 0) + 1

        for rec in cleaned:
            ns = rec.get("namespace")
            ref = rec.get("refName")
            old_name = rec.get("name")
            if not ref or not old_name or ns not in ("ITEM", "GEM"):
                continue
            new_name = non_uniq_map.get((ns, ref))
            if (
                new_name
                and new_name != old_name
                and old_name not in live_loc_names
                and loc_ref_counts.get((ns, new_name), 0) == 1
            ):
                rec["name"] = new_name
                renamed.append((ns, ref, old_name, new_name))

    # Track existing entries in cleaned
    existing_item_refs = {
        rec["refName"] for rec in cleaned if rec.get("namespace") == "ITEM" and rec.get("refName")
    }
    existing_gem_refs = {
        rec["refName"] for rec in cleaned if rec.get("namespace") == "GEM" and rec.get("refName")
    }
    existing_trade_tags = {
        rec["tradeTag"] for rec in cleaned if rec.get("tradeTag")
    }
    existing_uniq_pairs = {
        (rec["refName"], (rec.get("unique") or {}).get("base"))
        for rec in cleaned
        if rec.get("namespace") == "UNIQUE" and rec.get("refName")
    }

    added_items: list[dict[str, Any]] = []
    added_gems: list[dict[str, Any]] = []
    added_uniques: list[dict[str, Any]] = []
    added_static: list[dict[str, Any]] = []

    # 3. Synthesize missing non-unique ITEMs and GEMs from EN trade2/data/items
    for g_en in en_items["result"]:
        gid = g_en["id"]
        for entry in g_en["entries"]:
            if (entry.get("flags") or {}).get("unique"):
                continue
            ref = _entry_key(entry)
            if not ref:
                continue

            if gid == "gem":
                if ref in existing_gem_refs or ref in existing_item_refs:
                    continue
                loc_name = non_uniq_map.get(("GEM", ref), ref)
                rec = {
                    "name": loc_name,
                    "refName": ref,
                    "namespace": "GEM",
                    "icon": "%NOT_FOUND%",
                    "tags": [],
                    "craftable": {"category": "Support Skill Gem"},
                    "w": 1,
                    "h": 1,
                    "gem": {"awakened": False, "transfigured": False},
                }
                added_gems.append(rec)
                existing_gem_refs.add(ref)
                continue

            if ref in existing_item_refs:
                continue

            loc_name = non_uniq_map.get(("ITEM", ref), ref)
            variant = derive_variant_template(ref, en_base_lookup)
            st_info = en_st_by_text.get(ref)

            if variant:
                craftable = variant["craftable"] or {
                    "category": infer_category(gid, ref, None)
                }
                rec = {
                    "name": loc_name,
                    "refName": ref,
                    "namespace": "ITEM",
                    "icon": variant["icon"],
                    "tags": variant["tags"],
                    "craftable": craftable,
                    "w": variant["w"],
                    "h": variant["h"],
                }
            elif st_info:
                w, h = infer_dimensions_from_icon(st_info["image"])
                rec = {
                    "name": loc_name,
                    "refName": ref,
                    "namespace": "ITEM",
                    "icon": f"{IMAGE_PREFIX}{st_info['image']}" if st_info["image"] else "%NOT_FOUND%",
                    "tags": infer_static_tags(st_info["group"], ref),
                    "craftable": {"category": infer_category(gid, ref, st_info["group"])},
                    "w": w,
                    "h": h,
                }
                norm_tag = normalize_trade_tag(st_info["id"])
                if norm_tag:
                    rec["tradeTag"] = norm_tag
                    existing_trade_tags.add(norm_tag)
            else:
                rec = {
                    "name": loc_name,
                    "refName": ref,
                    "namespace": "ITEM",
                    "icon": "%NOT_FOUND%",
                    "tags": [],
                    "craftable": {"category": infer_category(gid, ref, None)},
                    "w": 1,
                    "h": 1,
                }

            added_items.append(rec)
            existing_item_refs.add(ref)
            if lang == "en" or ref not in en_base_lookup:
                en_base_lookup[ref] = rec

    # 4. Synthesize missing static-only ITEMs (present in trade2/data/static, not in items)
    for tid, st_info in en_st_by_id.items():
        ref = st_info["text"]
        if not ref:
            continue
        norm_tag = normalize_trade_tag(tid)
        if (norm_tag and norm_tag in existing_trade_tags) or ref in existing_item_refs:
            continue
        loc_name = static_en_to_loc.get(ref, ref)
        w, h = infer_dimensions_from_icon(st_info["image"])
        rec = {
            "name": loc_name,
            "refName": ref,
            "namespace": "ITEM",
            "icon": f"{IMAGE_PREFIX}{st_info['image']}" if st_info["image"] else "%NOT_FOUND%",
            "tags": infer_static_tags(st_info["group"], ref),
            "craftable": {"category": infer_category("currency", ref, st_info["group"])},
            "w": w,
            "h": h,
        }
        if norm_tag:
            rec["tradeTag"] = norm_tag
            existing_trade_tags.add(norm_tag)
        added_static.append(rec)
        existing_item_refs.add(ref)
        en_base_lookup.setdefault(ref, rec)

    # 5. Synthesize missing UNIQUE (refName, unique.base) pairs
    for g_en in en_items["result"]:
        for entry in g_en["entries"]:
            if not (entry.get("flags") or {}).get("unique"):
                continue
            ref = entry.get("name") or ""
            base_name = entry.get("type") or ""
            if not ref or not base_name:
                continue
            pair = (ref, base_name)
            if pair in existing_uniq_pairs:
                continue

            loc_name = uniq_map.get(pair, ref)
            base_rec = en_base_lookup.get(base_name) or derive_variant_template(
                base_name, en_base_lookup
            )
            icon = en_uniq_icon.get(ref) or (base_rec or {}).get("icon") or "%NOT_FOUND%"
            tags = list((base_rec or {}).get("tags") or [])
            w = (base_rec or {}).get("w", 1)
            h = (base_rec or {}).get("h", 1)

            rec = {
                "name": loc_name,
                "refName": ref,
                "namespace": "UNIQUE",
                "unique": {"base": base_name},
                "icon": icon,
                "tags": tags,
                "w": w,
                "h": h,
            }
            added_uniques.append(rec)
            existing_uniq_pairs.add(pair)

    final_records = cleaned + added_items + added_gems + added_static
    final_records = insert_uniques_contiguously(final_records, added_uniques)

    if not dry_run:
        save_ndjson(lang_path, final_records)

    return {
        "lang": lang,
        "before": len(raw_records),
        "after": len(final_records),
        "removed_stubs": removed_stubs,
        "renamed": renamed,
        "added_items": added_items,
        "added_gems": added_gems,
        "added_static": added_static,
        "added_uniques": added_uniques,
        "warnings": warnings,
        "final_records": final_records,
    }


def check_stats_diff(lang: str, en_stats_api: dict[str, Any]) -> None:
    stats_path = DATA_DIR / lang / "stats.ndjson"
    if not stats_path.exists():
        print(f"  [stats] Missing {stats_path}")
        return
    nd = load_ndjson(stats_path)
    nd_ids: set[str] = set()
    for obj in nd:
        stats = obj["stats"] if "stats" in obj else [obj]
        for st in stats:
            ids = ((st.get("trade") or {}).get("ids") or {})
            for lst in ids.values():
                nd_ids.update(lst)
    api_explicit = [
        (e["id"], e["text"])
        for grp in en_stats_api["result"]
        for e in grp["entries"]
        if e["id"].startswith("explicit.") and e["id"] not in nd_ids
    ]
    print(f"  [stats:{lang}] ndjson trade IDs={len(nd_ids)}, missing explicit={len(api_explicit)}")
    for tid, txt in api_explicit[:15]:
        print(f"    - {tid}: {txt}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync PoE2 patch items into EE2 items.ndjson")
    parser.add_argument(
        "--langs",
        default="en,pt",
        help="Comma-separated languages or 'all' (default: en,pt)",
    )
    parser.add_argument("--dry-run", action="store_true", help="Report changes without writing")
    parser.add_argument(
        "--skip-index", action="store_true", help="Skip rebuilding *.index.bin files"
    )
    parser.add_argument(
        "--check-stats", action="store_true", help="Also audit stats.ndjson vs live Trade2 API"
    )
    args = parser.parse_args()

    if args.langs.strip().lower() == "all":
        langs = list(LANG_URLS.keys())
    else:
        langs = [x.strip() for x in args.langs.split(",") if x.strip()]
    # Always process EN first so base-item lookups include newly-added EN bases.
    if "en" in langs:
        langs = ["en", *[l for l in langs if l != "en"]]

    for lang in langs:
        if lang not in LANG_URLS:
            print(f"ERROR: Unsupported language '{lang}'. Valid: {', '.join(LANG_URLS)}")
            return 1

    print("Fetching canonical EN Trade2 data...")
    en_items = fetch_json(f"{LANG_URLS['en']}/api/trade2/data/items")
    en_static = fetch_json(f"{LANG_URLS['en']}/api/trade2/data/static")
    en_base_records = load_ndjson(DATA_DIR / "en" / "items.ndjson")

    for lang in langs:
        print(f"\n=== Syncing [{lang}] ({'DRY RUN' if args.dry_run else 'WRITE'}) ===")
        res = sync_language(lang, en_items, en_static, en_base_records, args.dry_run)
        if lang == "en":
            en_base_records = res["final_records"]

        print(
            f"  records: {res['before']} -> {res['after']} | "
            f"removed stubs: {res['removed_stubs']} | "
            f"renamed: {len(res['renamed'])} | "
            f"+items: {len(res['added_items'])} | "
            f"+gems: {len(res['added_gems'])} | "
            f"+static: {len(res['added_static'])} | "
            f"+uniques: {len(res['added_uniques'])}"
        )
        for ns, ref, old, new in res["renamed"]:
            print(f"  RENAMED [{ns}] {ref!r}: {old!r} -> {new!r}")
        for rec in res["added_items"]:
            print(f"  +ITEM   {rec['refName']!r} -> {rec['name']!r} [{rec['craftable']['category']}]")
        for rec in res["added_gems"]:
            print(f"  +GEM    {rec['refName']!r} -> {rec['name']!r}")
        for rec in res["added_static"]:
            print(
                f"  +STATIC {rec['refName']!r} -> {rec['name']!r} "
                f"[tag={rec.get('tradeTag')}, cat={rec['craftable']['category']}]"
            )
        for rec in res["added_uniques"]:
            print(
                f"  +UNIQUE {rec['refName']!r} ({rec['unique']['base']}) -> {rec['name']!r}"
            )
        for warn in res["warnings"]:
            print(f"  WARN: {warn}")

    if args.check_stats:
        print("\n=== Auditing stats.ndjson vs live EN Trade2 API ===")
        en_stats_api = fetch_json(f"{LANG_URLS['en']}/api/trade2/data/stats")
        for lang in langs:
            check_stats_diff(lang, en_stats_api)

    if not args.dry_run and not args.skip_index:
        print("\nRebuilding *.index.bin via make-index-files.mjs...")
        proc = subprocess.run(["node", str(MAKE_INDEX_SCRIPT)], cwd=str(REPO_ROOT))
        if proc.returncode != 0:
            print("ERROR: make-index-files.mjs failed!")
            return proc.returncode
        print("Indexes rebuilt successfully.")

    return 0


if __name__ == "__main__":
    sys.exit(main())
