#!/usr/bin/env python3
"""Read-only verification of a separately supplied, externally pinned offline kit.

Does not download, install, enable providers, edit configuration, or touch data.
The manifest digest must come from the delivery receipt, not from the kit itself.
"""
import argparse
import hashlib
import json
import platform
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys

CONTRACTS = (
    "V6_BO/package.json", "V6_BO/package-lock.json",
    "V6_WEB/package.json", "V6_WEB/package-lock.json",
    "V6_BO/tools/requirements-models.txt",
)


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate-json-key")
        result[key] = value
    return result


def safe_path(value):
    if (not isinstance(value, str) or not value or len(value) > 1024
            or any(c in value for c in '\\:*?"<>|') or any(ord(c) < 32 for c in value)):
        raise ValueError("unsafe-kit-path")
    path = PurePosixPath(value)
    if path.is_absolute() or str(path) != value or any(p in ("", ".", "..") for p in value.split("/")):
        raise ValueError("unsafe-kit-path")
    return path


def regular_file(root, name):
    parts = safe_path(name).parts
    current = root
    for part in parts:
        current = current / part
        if current.is_symlink():
            raise ValueError("symlink-in-kit")
    if not stat.S_ISREG(current.stat().st_mode):
        raise ValueError("nonregular-kit-file")
    return current


def digest(file):
    with file.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify(kit, expected, source, require_compatible=False):
    if not re.fullmatch(r"[0-9a-f]{64}", expected):
        raise ValueError("external-manifest-sha256-required")
    kit, source = Path(kit), Path(source)
    if kit.is_symlink() or not kit.is_dir():
        raise ValueError("kit-directory-required")
    manifest_file = regular_file(kit, "manifest.json")
    if manifest_file.stat().st_size > 4 * 1024 * 1024 or digest(manifest_file) != expected:
        raise ValueError("manifest-digest-mismatch")
    manifest = json.loads(manifest_file.read_text(encoding="utf-8"), object_pairs_hook=unique_object)
    sha = manifest.get("sourceSha", "")
    entries = manifest.get("files")
    if (type(manifest.get("schemaVersion")) is not int or manifest["schemaVersion"] != 1
            or not isinstance(sha, str) or not re.fullmatch(r"[0-9a-f]{40}", sha)
            or not isinstance(entries, list) or not 1 <= len(entries) <= 10000):
        raise ValueError("invalid-kit-manifest")
    seen, folded, total = set(), set(), 0
    for entry in entries:
        name, size, checksum = entry.get("path"), entry.get("bytes"), entry.get("sha256", "")
        safe_path(name)
        if name.casefold() == "manifest.json" or name.casefold() in folded:
            raise ValueError("duplicate-or-reserved-kit-file")
        seen.add(name)
        folded.add(name.casefold())
        if type(size) is not int or not 0 <= size <= 1024 ** 3 or not re.fullmatch(r"[0-9a-f]{64}", checksum):
            raise ValueError("invalid-kit-file-contract")
        total += size
        if total > 4 * 1024 ** 3:
            raise ValueError("kit-too-large")
        file = regular_file(kit, name)
        if file.stat().st_size != size or digest(file) != checksum:
            raise ValueError("kit-file-digest-mismatch: " + name)
    actual = set()
    for path in kit.rglob("*"):
        if path.is_symlink():
            raise ValueError("symlink-in-kit")
        if path.is_file():
            actual.add(path.relative_to(kit).as_posix())
    if actual != seen | {"manifest.json"}:
        raise ValueError("unlisted-or-missing-kit-file")
    for name in CONTRACTS:
        contract = "source-contract/" + name
        if contract not in seen:
            raise ValueError("source-contract-missing")
        result = subprocess.run(["git", "-C", str(source), "show", sha + ":" + name],
                                capture_output=True, check=False, timeout=20)
        expected_bytes = regular_file(kit, contract).read_bytes()
        if result.returncode or result.stdout != expected_bytes:
            raise ValueError("git-source-contract-mismatch: " + name)
        if regular_file(source, name).read_bytes() != expected_bytes:
            raise ValueError("working-source-contract-mismatch: " + name)
    current = {"system": platform.system(), "machine": platform.machine(),
               "python": f"{sys.version_info.major}.{sys.version_info.minor}"}
    compatible = manifest.get("platform") == current
    if require_compatible and not compatible:
        raise ValueError("offline-recipe-platform-mismatch")
    return {"verified": True, "sourceSha": sha, "manifestSha256": expected,
            "filesVerified": len(seen), "bytesVerified": total,
            "recipePlatformCompatible": compatible, "installed": False,
            "financialDataPermissionCertified": False, "productionApproved": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--kit", required=True)
    parser.add_argument("--source", required=True)
    parser.add_argument("--expect-manifest-sha256", required=True)
    parser.add_argument("--require-compatible", action="store_true")
    args = parser.parse_args()
    try:
        print(json.dumps(verify(args.kit, args.expect_manifest_sha256, args.source,
                                args.require_compatible), ensure_ascii=False))
    except (ValueError, OSError, TypeError, AttributeError, subprocess.TimeoutExpired) as error:
        print(json.dumps({"verified": False, "reason": str(error)}, ensure_ascii=False))
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
