#!/usr/bin/env python3

import json
import sys


def extract_version_from_package_json() -> str:
    with open("main/package.json", "r", encoding="utf-8") as file:
        package_data: dict[str, str] = json.load(file)
    return package_data["version"]


def extract_version_from_package_lock() -> tuple[str, str]:
    with open("main/package-lock.json", "r", encoding="utf-8") as file:
        package_lock_data = json.load(file)
    top_version: str = package_lock_data["version"]
    packages_version: str = package_lock_data["packages"][""]["version"]
    return top_version, packages_version


def main() -> None:
    package_json_version = extract_version_from_package_json()
    package_lock_top_version, package_lock_packages_version = (
        extract_version_from_package_lock()
    )

    if (
        package_json_version != package_lock_top_version
        or package_json_version != package_lock_packages_version
    ):
        print("Version mismatch detected:")
        print(f"  main/package.json version: {package_json_version}")
        print(f"  main/package-lock.json top-level version: {package_lock_top_version}")
        print(
            f"  main/package-lock.json packages[''] version: {package_lock_packages_version}"
        )
        sys.exit(1)

    print(f"Version check passed. All versions are consistent ({package_json_version}).")


if __name__ == "__main__":
    main()
