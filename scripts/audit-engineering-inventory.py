#!/usr/bin/env python3
"""Read-only engineering inventory of one committed Git tree; no network or installs."""
from __future__ import annotations

import argparse
import base64
import binascii
import collections
import json
import os
import posixpath
import re
import subprocess
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
APPS = ("V6_BO/", "V6_WEB/", "ashare-strategy-lab/", "streamlit_readonly/", "scripts/")
EXCLUDED = {"docs", "history", "integration", "tests", "node_modules", "vendor", "dist", "archive", "archives", "third_party"}
CODE = {".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py"}
TEXT = CODE | {".json", ".html", ".htm", ".css", ".yml", ".yaml", ".toml", ".sh", ".bash", ".ps1", ".cmd", ".bat"}
WEIGHTS = {".safetensors", ".onnx", ".pt", ".pth", ".pkl", ".joblib", ".gguf"}
REQ = re.compile(r"(?:requirements|constraints)(?:[-_.][\w.-]+)?\.txt", re.I)
NAME = re.compile(r"(?:@[a-zA-Z0-9_.-]+/)?[a-zA-Z0-9_.-]+\Z")
VERSION = re.compile(r"\d+(?:\.\d+)*(?:[-+._][a-zA-Z0-9.+_-]+)?\Z")
URL = re.compile(r"https?://[^\s'\"`<>\\]+", re.I)
IMPORT = re.compile(r"(?:\brequire\s*\(\s*|\bimport\s*\(\s*|\bfrom\s+|\bimport\s+)['\"](\.{1,2}/[^'\"\n]+)['\"]")
MAX_TEXT = 2 * 1024 * 1024
MAX_BLOBS = 30000
MAX_TOTAL = 128 * 1024 * 1024
GIT_ENV = {**os.environ, "GIT_NO_LAZY_FETCH": "1", "GIT_NO_REPLACE_OBJECTS": "1"}


def git(root, *args):
    return subprocess.check_output(["git", *args], cwd=root, env=GIT_ENV, timeout=60)


def eligible(path):
    p = PurePosixPath(path)
    root_config = len(p.parts) == 1 and (kind(path) == "manifest" or p.name in {"Dockerfile", "Procfile", ".env"}
                                        or p.name.startswith(".env.") or p.suffix.lower() in WEIGHTS)
    return ((root_config or path.startswith(APPS) or path.startswith(".github/workflows/"))
            and not EXCLUDED.intersection(p.parts[:-1]))


def test_code(path):
    p = PurePosixPath(path)
    test_name = (p.name.startswith(("_test_", "test_")) or p.stem.endswith((".test", ".spec", "_test")))
    return (path.startswith(APPS) and not (EXCLUDED - {"tests"}).intersection(p.parts[:-1])
            and ({"tests", "__tests__"}.intersection(p.parts[:-1]) or test_name)
            and p.suffix.lower() in CODE)


def requirement_name(path):
    return REQ.fullmatch(PurePosixPath(path).name) is not None


def kind(path):
    name = PurePosixPath(path).name
    if name in {"package.json", "package-lock.json", "npm-shrinkwrap.json", "pyproject.toml", "Pipfile", "Pipfile.lock", "poetry.lock", "uv.lock"} or requirement_name(path):
        return "manifest"
    if PurePosixPath(path).suffix.lower() in TEXT or name in {"Dockerfile", "Procfile"} or name.startswith(".env.") or name == ".env":
        return "source"
    return None


def tree_at(root, ref):
    if ref != "HEAD" and not re.fullmatch(r"[0-9a-f]{40}|[0-9a-f]{64}", ref):
        raise ValueError("ref must be HEAD or a full commit object ID")
    revision = git(root, "rev-parse", "--verify", ref + "^{commit}").decode().strip()
    tree = git(root, "rev-parse", revision + "^{tree}").decode().strip()
    raw = git(root, "ls-tree", "-r", "-z", "-l", "--full-tree", revision)
    entries = {}
    for record in raw.split(b"\0"):
        if not record:
            continue
        meta, filename = record.split(b"\t", 1)
        mode, typ, oid, size = meta.decode("ascii").split()
        name = filename.decode("utf-8", errors="strict")
        entries[name] = {"mode": mode, "type": typ, "oid": oid, "size": int(size) if size != "-" else None}
    if len(entries) > MAX_BLOBS:
        raise ValueError("committed tree exceeds inventory entry limit")
    return revision, tree, entries


def read_blobs(root, requested):
    # Batch reads from Git objects, not the working tree; no checkout, imports or package scripts.
    data = {}
    with subprocess.Popen(["git", "cat-file", "--batch"], cwd=root, env=GIT_ENV, stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
        try:
            for oid, size in requested.items():
                proc.stdin.write((oid + "\n").encode("ascii"))
                proc.stdin.flush()
                header = proc.stdout.readline().decode("ascii").strip().split()
                if header != [oid, "blob", str(size)]:
                    raise ValueError("unexpected Git blob header")
                value = proc.stdout.read(size)
                if len(value) != size or proc.stdout.read(1) != b"\n":
                    raise ValueError("incomplete Git blob")
                data[oid] = value
            proc.stdin.close()
            if proc.wait(timeout=10) != 0:
                raise ValueError("git cat-file failed")
        finally:
            if proc.poll() is None:
                proc.kill()
    return data


def names(obj):
    if not isinstance(obj, dict) or any(not NAME.fullmatch(k) or not isinstance(v, str) for k, v in obj.items()):
        raise ValueError("invalid dependency declaration")
    return obj


def spec_type(value):
    if VERSION.fullmatch(value):
        return "exact"
    if value.startswith(("^", "~", ">", "<", "=", "*")):
        return "range"
    return "other-review"


def valid_integrity(value):
    """Check canonical SRI digest encoding/length, not installed artifact bytes."""
    if not isinstance(value, str) or not value:
        return False
    lengths = {"sha1": 20, "sha256": 32, "sha384": 48, "sha512": 64}
    for token in value.split():
        m = re.fullmatch(r"(sha1|sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})", token)
        if not m:
            return False
        try:
            digest = base64.b64decode(m[2], validate=True)
        except (ValueError, binascii.Error):
            return False
        if len(digest) != lengths[m[1]] or base64.b64encode(digest).decode("ascii") != m[2]:
            return False
    return bool(value.split())


def npm_inventory(path, texts):
    manifest = json.loads(texts[path])
    if not isinstance(manifest, dict):
        raise ValueError("invalid package manifest")
    directory = posixpath.dirname(path)
    lock_path = next((posixpath.join(directory, n) for n in ("npm-shrinkwrap.json", "package-lock.json")
                      if posixpath.join(directory, n) in texts), None)
    sections = ("dependencies", "devDependencies", "optionalDependencies", "peerDependencies")
    declared = {section: names(manifest.get(section, {})) for section in sections}
    direct = [{"section": section, "name": name, "specKind": spec_type(spec)}
              for section in sections for name, spec in sorted(declared[section].items())]
    for row in direct:
        spec = declared[row["section"]][row["name"]]
        row["exactVersion"] = spec if row["specKind"] == "exact" else None
    result = {"path": path, "lockPath": lock_path, "direct": direct, "lockedPackageCount": 0,
              "missingIntegrity": [], "missingLicenseMetadata": [], "installScriptPackages": [],
              "rootDeclarationMismatch": [], "nonRegistryOrUnverifiedSource": [], "missingDirectLockEntry": [],
              "weakIntegrity": [], "lockedPackages": []}
    if lock_path is None:
        result["status"] = "missing-lock" if direct else "no-external-declarations"
        return result
    lock = json.loads(texts[lock_path]); packages = lock.get("packages")
    if lock.get("lockfileVersion") not in (2, 3) or not isinstance(packages, dict) or not isinstance(packages.get(""), dict):
        result["status"] = "unsupported-lock-format"
        return result
    for section in sections:
        if names(packages[""].get(section, {})) != declared[section]:
            result["rootDeclarationMismatch"].append(section)
        for dep in declared[section]:
            if "node_modules/" + dep not in packages:
                result["missingDirectLockEntry"].append({"section": section, "name": dep})
    for key, item in sorted(packages.items()):
        if not key:
            continue
        if not isinstance(item, dict) or not re.fullmatch(r"(?:node_modules/(?:@[\w.-]+/)?[\w.-]+/)*node_modules/(?:@[\w.-]+/)?[\w.-]+", key):
            raise ValueError("unreviewed lock entry shape")
        result["lockedPackageCount"] += 1
        if item.get("hasInstallScript") is True:
            result["installScriptPackages"].append(key)
        if not isinstance(item.get("license"), str) or not item["license"].strip():
            result["missingLicenseMetadata"].append(key)
        integrity = item.get("integrity")
        integrity_valid = valid_integrity(integrity)
        if not integrity_valid:
            result["missingIntegrity"].append(key)
        elif all(token.startswith("sha1-") for token in integrity.split()):
            result["weakIntegrity"].append(key)
        version = item.get("version")
        license_value = item.get("license")
        result["lockedPackages"].append({"name": key,
            "version": version if isinstance(version, str) and VERSION.fullmatch(version) else None,
            "license": license_value if isinstance(license_value, str) and re.fullmatch(r"[\w.()+ -]{1,100}", license_value) else None,
            "integrityMetadataValid": integrity_valid, "hasInstallScript": item.get("hasInstallScript") is True})
        resolved = item.get("resolved")
        try:
            parsed = urlsplit(resolved) if isinstance(resolved, str) else None
            ordinary = parsed and parsed.scheme == "https" and parsed.hostname == "registry.npmjs.org" and not parsed.username and not parsed.password and not parsed.query and not parsed.fragment and parsed.port in (None, 443)
        except ValueError:
            ordinary = False
        if not ordinary or item.get("link") is True:
            result["nonRegistryOrUnverifiedSource"].append(key)
    result["status"] = "review-required" if any(result[k] for k in ("rootDeclarationMismatch", "missingDirectLockEntry", "missingIntegrity", "nonRegistryOrUnverifiedSource", "weakIntegrity")) else "lock-metadata-consistent"
    return result


def python_inventory(path, texts):
    rows = []
    for number, raw in enumerate(texts[path].splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        inc = re.fullmatch(r"(?:-r|-c|--requirement|--constraint)\s+([\w./-]+)", line)
        if inc:
            target = posixpath.normpath(posixpath.join(posixpath.dirname(path), inc[1]))
            rows.append({"line": number, "kind": "include", "target": target if target in texts else None, "available": target in texts})
            continue
        m = re.fullmatch(r"([A-Za-z0-9_.-]+)(?:\[[\w,.-]+\])?\s*([^;#]*?)(?:\s*;[^#]*)?(?:\s+#.*)?", line)
        if line.startswith("-") or not m or m[2].lstrip().startswith("@"):
            rows.append({"line": number, "kind": "manual-review"})
            continue
        spec = m[2].strip()
        rows.append({"line": number, "name": m[1], "kind": "exact" if spec.startswith("==") and VERSION.fullmatch(spec[2:]) else "range-or-unpinned", "conditional": ";" in line})
    return {"path": path, "declarations": rows, "transitiveLockVerified": False, "installedArtifactsVerified": False}


def review_source_usage(candidates, texts):
    """Separate possible entry points and reference clues from absence of evidence.

    Never infer reachability, recent execution, or permission to remove a file.
    Only committed file paths and bounded counts are returned, not source strings.
    """
    wanted = set(candidates)
    by_name = collections.defaultdict(set)
    mentions = collections.defaultdict(set)
    ambiguous = collections.defaultdict(set)
    for p in wanted:
        by_name[PurePosixPath(p).name].add(p)
    token = re.compile(r"(?<![\w.@/-])([\w.@/-]+\.(?:js|mjs|cjs|ts|tsx|jsx|py))(?![\w.])")
    for consumer, body in sorted(texts.items()):
        for raw in set(token.findall(body)):
            names = by_name.get(PurePosixPath(raw).name, set()) - {consumer}
            if not names:
                continue
            normalized = posixpath.normpath(raw.lstrip('/'))
            relative = posixpath.normpath(posixpath.join(posixpath.dirname(consumer), raw))
            exact = {p for p in names if p == normalized or p == relative}
            if raw.startswith('/') and consumer.startswith(('V6_BO/public/', 'V6_WEB/public/')):
                app = consumer.split('/', 1)[0]
                exact |= names & {app + '/public/' + normalized}
            if len(exact) == 1:
                mentions[next(iter(exact))].add(consumer)
            elif not exact and len(names) == 1:
                ambiguous[next(iter(names))].add(consumer)
            else:
                for p in exact or names:
                    ambiguous[p].add(consumer)
    rows = []
    for p in sorted(wanted):
        reasons = []
        if mentions[p]:
            reasons.append('literal-path-mention')
        if ambiguous[p]:
            reasons.append('basename-or-ambiguous-mention')
        body = texts.get(p, '')
        if re.search(r'''require\.main\s*===\s*module|module\s*===\s*require\.main|__name__\s*==\s*['"]__main__['"]''', body):
            reasons.append('self-declared-cli-entry')
        if '/public/' in p:
            reasons.append('browser-resource-path')
        if PurePosixPath(p).name.startswith('_'):
            reasons.append('legacy-utility-name')
        if p not in texts:
            reasons.append('source-not-scanned')
        category = ('path-mention' if mentions[p] else 'possible-reference' if ambiguous[p]
                    else 'entry-or-resource-candidate' if any(x in reasons for x in ('self-declared-cli-entry', 'browser-resource-path'))
                    else 'unresolved-legacy-utility' if 'legacy-utility-name' in reasons else 'unresolved')
        rows.append({'path': p, 'category': category, 'reasons': reasons,
                     'pathMentionCount': len(mentions[p]), 'pathMentionExamples': sorted(mentions[p])[:8],
                     'ambiguousMentionCount': len(ambiguous[p]), 'ambiguousMentionExamples': sorted(ambiguous[p])[:8],
                     'unreachableProven': False, 'removeAuthorized': False})
    return rows


def audit(root=ROOT, ref="HEAD"):
    root = Path(root).resolve()
    if Path(git(root, "rev-parse", "--show-toplevel").decode().rstrip("\n")).resolve() != root:
        raise ValueError("inventory root must be the Git worktree root")
    revision, tree, entries = tree_at(root, ref)
    source_paths = {p for p, e in entries.items() if eligible(p) and not test_code(p) and e["mode"] in ("100644", "100755") and PurePosixPath(p).suffix.lower() in CODE}
    duplicates, basenames = collections.defaultdict(list), collections.defaultdict(list)
    for p in sorted(source_paths):
        if entries[p]["size"] >= 120:
            duplicates[entries[p]["oid"]].append(p)
        basenames[PurePosixPath(p).name].append(p)
    skipped, requested, selected, total = [], {}, {}, 0
    for p, e in sorted(entries.items()):
        if not ((eligible(p) and kind(p)) or test_code(p)):
            continue
        if e["mode"] not in ("100644", "100755"):
            skipped.append({"path": p, "reason": "non-regular-git-entry"}); continue
        if e["size"] > MAX_TEXT or total + (0 if e["oid"] in requested else e["size"]) > MAX_TOTAL:
            skipped.append({"path": p, "reason": "scan-size-limit"}); continue
        if e["oid"] not in requested:
            requested[e["oid"]] = e["size"]; total += e["size"]
        selected[p] = e["oid"]
    blobs = read_blobs(root, requested)
    texts = {}
    for p, oid in selected.items():
        try:
            texts[p] = blobs[oid].decode("utf-8", errors="strict")
        except UnicodeDecodeError:
            skipped.append({"path": p, "reason": "non-utf8"})
    hosts = collections.defaultdict(set); refs = collections.defaultdict(set); unresolved = collections.defaultdict(int)
    test_refs = collections.defaultdict(set); symbols = collections.defaultdict(set)
    for p, text in sorted(texts.items()):
        # Only hostnames, not full URLs, credentials, query parameters or source snippets.
        for raw in ([] if test_code(p) else URL.findall(text)):
            try:
                host = urlsplit(raw).hostname
                if host and re.fullmatch(r"[a-zA-Z0-9.:-]{1,253}", host):
                    hosts[host.lower()].add(p)
            except ValueError:
                continue
        if PurePosixPath(p).suffix.lower() not in CODE - {".py"}:
            continue
        if not test_code(p):
            for symbol in re.findall(r"\bfunction\s+([A-Za-z_$][\w$]{9,})\s*\(", text):
                symbols[symbol].add(p)
        for raw in IMPORT.findall(text):
            base = posixpath.normpath(posixpath.join(posixpath.dirname(p), raw))
            candidates = [base] + [base + ext for ext in sorted(CODE - {".py"}) + [".json"]] + [posixpath.join(base, "index" + ext) for ext in (".js", ".mjs", ".cjs", ".ts", ".tsx")]
            matches = [candidate for candidate in candidates if candidate in entries and entries[candidate]["mode"] in ("100644", "100755")]
            if len(matches) == 1:
                (test_refs if test_code(p) else refs)[matches[0]].add(p)
            else:
                unresolved[p] += 1
    npm, python, manifest_review = [], [], []
    for p in sorted(texts):
        name = PurePosixPath(p).name
        try:
            if name == "package.json":
                npm.append(npm_inventory(p, texts))
            elif requirement_name(p):
                python.append(python_inventory(p, texts))
            elif name in {"pyproject.toml", "Pipfile", "Pipfile.lock", "poetry.lock", "uv.lock"}:
                manifest_review.append(p)
        except (ValueError, TypeError, AttributeError, KeyError):
            skipped.append({"path": p, "reason": "manifest-not-safely-interpreted"})
    leads = sorted(p for p in source_paths if p not in refs and p not in test_refs)
    usage = review_source_usage(leads, texts)
    return {"schemaVersion": 1, "revision": revision, "tree": tree, "scope": "committed-tree-static-review-only",
            "trackedEntries": len(entries), "sourceFileCount": len(source_paths), "scannedTextCount": len(texts), "scannedBlobBytes": total,
            "exactDuplicateSources": [{"blob": oid, "paths": paths} for oid, paths in sorted(duplicates.items()) if len(paths) > 1],
            "sameBasenameReview": [{"name": name, "paths": paths} for name, paths in sorted(basenames.items()) if len(paths) > 1],
            "literalRelativeJsReferences": [{"target": target, "consumers": sorted(consumers)} for target, consumers in sorted(refs.items())],
            "unresolvedOrAmbiguousLiteralReferences": [{"path": p, "count": count} for p, count in sorted(unresolved.items())],
            "literalTestReferences": [{"target": target, "tests": sorted(consumers)} for target, consumers in sorted(test_refs.items())],
            "sameNamedFunctions": [{"name": name, "paths": sorted(paths)} for name, paths in sorted(symbols.items()) if len(paths)>1],
            "noLiteralIncomingCandidates": leads,
            "sourceUsageReview": usage,
            "sourceUsageReviewSummary": dict(sorted(collections.Counter(r["category"] for r in usage).items())),
            "sourceRemovalAuthorized": False,
            "literalHttpHosts": [{"host": h, "paths": sorted(paths)} for h, paths in sorted(hosts.items())],
            "npm": npm, "pythonRequirements": python, "otherManifestsManualReview": manifest_review,
            "candidateModelArtifacts": [{"path": p, "blob": e["oid"], "size": e["size"]} for p, e in sorted(entries.items()) if eligible(p) and PurePosixPath(p).suffix.lower() in WEIGHTS],
            "notScannedOrUninterpreted": sorted(skipped, key=lambda row: (row["path"], row["reason"])),
            "limitations": ["literal references and same names are review leads, not semantic duplicates, coverage or unreachable-code proof; test references are separate from runtime hosts", "literal hostnames are not observed network calls; dynamic and SDK endpoints require runtime/source review", "declared integrity and license metadata are not verified artifacts, legal clearance, vulnerability scans or offline-install proof", "model file names and Git blobs do not establish model provenance, license or weight completeness", "no deployment, dependency installation, external request or production authority"]}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", default="HEAD", help="HEAD or exact full commit ID")
    args = parser.parse_args()
    try:
        print(json.dumps(audit(ref=args.ref), ensure_ascii=False, indent=2, sort_keys=True))
    except (ValueError, OSError, subprocess.SubprocessError, UnicodeError):
        parser.exit(1, "Engineering inventory failed; no completion claim.\n")


if __name__ == "__main__":
    main()
