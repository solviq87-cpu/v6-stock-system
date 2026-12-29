#!/usr/bin/env python3
"""Build and verify one exact, complete Git-tracked V6 engineering snapshot.

This is a SOURCE archive, not a runtime-data backup, a Git history bundle, or
proof of production deployment. The manifest verifies every Git tree blob.
Schema 1 keeps the original flat layout. Larger deliveries use schema 2 with
bounded ZIP volumes inside the same output ZIP, covered by one root manifest.
Schema 3 stores the first partition directly at the root to avoid duplicating
large compressed assets in a nested volume. The combined byte bound is unchanged.
"""
import argparse
import hashlib
import io
import importlib.util
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tempfile
import zipfile

SHA = re.compile(r"[0-9a-f]{40}\Z")
BUNDLE_ROOT = "V6_FULL_{short}/"
STAMP = (2026, 11, 14, 0, 0, 0)
MAX_FILES = 12000
MAX_VOLUMES = 2
MAX_FILE_BYTES = 100 * 1024 * 1024
MAX_TOTAL_BYTES = 512 * 1024 * 1024
PRIVATE_DIRS = {".fayo-owner-recovery", ".git", "node_modules", "__pycache__", ".workbuddy", ".kline_cache", ".pytest_cache", ".holdings_bak"}
PRIVATE_FILENAMES = {"access.json", "config.json", "holdings.json", "paper.json", "pushlog.json", ".holdings_ops.json",
                     ".holdings_pull_history.json", ".holdings_push.json", "news.json", "news-journal-tip.json", "owner-setup-token",
                     "stocks_snapshot.json", "learnall.json", "learn_history.json", "ztpre.json"}
PRIVATE_PREFIXES = tuple(form for name in PRIVATE_FILENAMES
                         for form in (name + ".", "." + name + ".", "." + name + "-"))
REQUIRED = (
    "AGENTS.md", "V6_BO/AGENTS.md", "V6_BO/server.js", "V6_BO/package.json",
    "V6_BO/public/index.html", "V6_BO/public/mobile.html", "V6_BO/public/research.html",
    "V6_BO/public/assets/stock-list-import.js", "V6_BO/public/assets/stock-list-parser.js",
    "V6_BO/public/assets/research-workspace.js", "V6_BO/src/server/stock-workbook-job.js",
    "V6_BO/src/core/monitor-capacity.js", "V6_BO/src/core/research-workspace.js",
    "V6_BO/src/core/research-workspace-store.js", "V6_BO/tests/stock-list-import.test.js",
    "V6_BO/tests/research-workspace.test.js", "V6_BO/scripts/build-windows-host-bundle.py",
    "V6_BO/scripts/build-complete-engineering-bundle.py", "V6_BO/tests/test_complete_engineering_bundle.py",
    "V6_WEB/workbuddy/index.html", ".github/workflows/v6-ci.yml",
)


def git(repo, *args, input_bytes=None):
    result = subprocess.run(["git", "-C", str(repo), *args], input=input_bytes,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            timeout=90, check=False)
    if result.returncode:
        raise ValueError("git-source-unavailable: " + result.stderr.decode("utf-8", "replace")[-300:])
    return result.stdout


def check_path(value):
    if not isinstance(value, str) or not value or "\\" in value or "\0" in value or "\n" in value or "\r" in value:
        raise ValueError("unsafe-path")
    path = PurePosixPath(value)
    if path.is_absolute() or str(path) != value or any(p in ("", ".", "..") for p in value.split("/")):
        raise ValueError("unsafe-path")
    if any(part.casefold() in PRIVATE_DIRS for part in path.parts):
        raise ValueError("private-path-tracked")
    filename = path.name.casefold()
    if (filename in PRIVATE_FILENAMES or filename.startswith(PRIVATE_PREFIXES)
            or filename == "credentials.env" or filename.startswith("credentials.env.")
            or tuple(path.parts[:2]) in (("V6_BO", "data"), ("V6_BO", "durable"))):
        raise ValueError("private-path-tracked")
    if (filename.startswith(".env") and path.name != ".env.example") or path.suffix.casefold() in (".pem", ".key", ".pfx", ".p12"):
        raise ValueError("private-path-tracked")
    return value


def tree_files(repo, sha):
    if not SHA.fullmatch(sha):
        raise ValueError("full-source-sha-required")
    resolved = git(repo, "rev-parse", "--verify", sha + "^{commit}").decode().strip()
    if resolved != sha:
        raise ValueError("not-exact-commit")
    result = git(repo, "ls-tree", "-r", "--full-tree", "-z", sha)
    files = []
    for raw in filter(None, result.split(b"\0")):
        try:
            header, rawpath = raw.split(b"\t", 1)
            mode, kind, oid = header.decode("ascii").split(" ")
            name = rawpath.decode("utf-8", "strict")
        except (UnicodeDecodeError, ValueError) as e:
            raise ValueError("invalid-tree-entry") from e
        check_path(name)
        if kind != "blob" or mode not in ("100644", "100755") or not SHA.fullmatch(oid):
            raise ValueError("nonportable-tree-entry: " + name)
        files.append((name, mode, oid))
    if not files or len(files) > MAX_FILES * MAX_VOLUMES or len(set(n for n, _, _ in files)) != len(files):
        raise ValueError("invalid-tree-size-or-duplicates")
    missing = sorted(set(REQUIRED) - {n for n, _, _ in files})
    if missing:
        raise ValueError("required-feature-files-missing: " + ",".join(missing))
    return sorted(files)


def fetch_blobs(repo, entries):
    """Process fixed-size cat-file batches; no working tree files are read."""
    for start in range(0, len(entries), 16):
        group = entries[start:start + 16]
        out = git(repo, "cat-file", "--batch", input_bytes="".join(o + "\n" for _, _, o in group).encode("ascii"))
        stream = io.BytesIO(out)
        for name, mode, oid in group:
            head = stream.readline().decode("ascii", "strict").strip().split(" ")
            if len(head) != 3 or head[:2] != [oid, "blob"] or not head[2].isdigit():
                raise ValueError("git-blob-identity-mismatch")
            size = int(head[2])
            if size > MAX_FILE_BYTES:
                raise ValueError("oversized-git-blob")
            data = stream.read(size)
            if len(data) != size or stream.read(1) != b"\n":
                raise ValueError("git-blob-truncated")
            expected = hashlib.sha1(b"blob " + str(size).encode() + b"\0" + data).hexdigest()
            if expected != oid:
                raise ValueError("git-blob-checksum-mismatch")
            yield name, mode, oid, data
        if stream.read(1):
            raise ValueError("unexpected-git-output")


def host_runtime_selector():
    source = Path(__file__).with_name("build-windows-host-bundle.py")
    spec = importlib.util.spec_from_file_location("existing_host_bundle", source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.selected


HOST_RUNTIME_SELECTED = host_runtime_selector()


def included(name, profile):
    """Select delivery content only; every shipped blob keeps its Git bytes."""
    if profile not in ("full", "development", "runtime"):
        raise ValueError("unknown-delivery-profile")
    parts = PurePosixPath(name).parts
    if profile == "full":
        return True
    if parts[0] == "archive":
        return False
    if profile == "development":
        return True
    if name.startswith(('V6_BO/tests/helpers/', 'V6_BO/tests/fixtures/', 'V6_BO/deploy/windows-host/')):
        return True
    if parts[0] in ("tests", "docs", "V6_WEB") or "tests" in parts:
        return False
    if parts[:2] == ("V6_BO", "docs"):
        return False
    filename = parts[-1]
    if filename.startswith("_test") or filename.endswith((".test.js", ".test.mjs", ".test.cjs")):
        return False
    if parts[0] == "V6_BO":
        return HOST_RUNTIME_SELECTED(str(PurePosixPath(*parts[1:])))
    return True


def delivery_entries(repo, sha, profile):
    original = tree_files(repo, sha)
    selected = [entry for entry in original if included(entry[0], profile)]
    excluded = [{"path": name, "mode": mode, "gitBlobSha1": oid}
                for name, mode, oid in original if not included(name, profile)]
    proofs = [name for name in REQUIRED if included(name, profile)]
    return selected, excluded, proofs


def root_name(sha):
    return BUNDLE_ROOT.format(short=sha[:12])


def zipinfo(name, mode="100644"):
    z = zipfile.ZipInfo(name, STAMP)
    z.create_system = 3
    z.external_attr = (int(mode, 8) << 16)
    z.compress_type = zipfile.ZIP_DEFLATED
    z.flag_bits = 0x800
    return z


def canonical(value):
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, indent=2) + "\n").encode("utf-8")


def manifest_for(sha, profile, entries, excluded, proofs):
    split = len(entries) > MAX_FILES
    manifest = {"schemaVersion": 2 if split else 1, "repository": "solviq87-cpu/v6-stock-system",
                "sourceSha": sha, "scope": "all-Git-tracked-source-docs-tests-and-config-templates" if profile == "full" else profile + "-same-Git-source-selection",
                "gitHistoryIncluded": False, "runtimePrivateStateIncluded": False,
                "featureProofPaths": proofs, "files": [], "fileCount": len(entries), "sourceBytes": 0}
    if split:
        manifest["volumes"] = []
    if profile != "full":
        manifest.update({"deliveryProfile": profile, "excluded": excluded,
                         "restoreFrom": {"sourceSha": sha, "profile": "full"}})
    return manifest


def metadata(manifest):
    guide = ("天枢智策 V6 · 完整 Git 源码工程快照\n"
             "来源提交：" + manifest["sourceSha"] + "\n"
             "交付形态：" + manifest.get("deliveryProfile", "full") + "。全部来源、文件及排除恢复索引见 ENGINEERING_MANIFEST.json。\n"
             "不包含 .git 提交历史、未跟踪运行数据、个人持仓、密钥、凭据或云端部署状态。\n"
             "先核验 ZIP 内 ENGINEERING_MANIFEST.json 的逐文件 SHA-256，再恢复依赖、运行测试。\n"
             "必须使用仓库既定的 V6_BO/AGENTS.md 与 V6_BO/README.md；本包不是已上线证明。\n")
    if manifest["schemaVersion"] == 3:
        guide += ("首批源码直接存放在外层 ZIP。请先对原包执行 verify，再解压到空目录。\n"
                  "将 volumes 中的续卷解压至同一目录，保留共同根目录和原相对路径。\n")
    elif "volumes" in manifest:
        guide += ("分卷快照。请先对外层 ZIP 执行原脚本 verify，核验全部分卷。\n"
                  "按 volumes 顺序将各内层 ZIP 手动展开到同一空目录，保留共同根目录和原相对路径。\n")
    return {"ENGINEERING_MANIFEST.json": canonical(manifest), "ENGINEERING_README.txt": guide.encode("utf-8")}


def check_budget(size):
    if size > MAX_TOTAL_BYTES:
        raise ValueError("total-source-too-large")


def check_members(zf, paths):
    names = zf.namelist()
    if len(names) != len(set(names)):
        raise ValueError("duplicate-zip-path")
    if len(names) != len(paths) or set(names) != set(paths) or any(m.filename != m.orig_filename for m in zf.infolist()):
        raise ValueError("incomplete-or-extra-archive-members")


def checked_member(zf, path, mode):
    member = zf.getinfo(path)
    if member.is_dir() or member.external_attr >> 16 != int(mode, 8):
        raise ValueError("zip-mode-or-size-disagreement")
    return member


def read_payload(zf, prefix, entries, available):
    for name, mode, oid in entries:
        member = checked_member(zf, prefix + name, mode)
        if member.file_size > MAX_FILE_BYTES:
            raise ValueError("oversized-git-blob")
        available -= member.file_size
        if available < 0:
            raise ValueError("total-source-too-large")
        data = zf.read(member)
        if (len(data) != member.file_size or
                hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest() != oid):
            raise ValueError("zip-payload-mismatch")
        yield name, mode, oid, data


def payload(repo, zf, entries, manifest, used, writing):
    prefix = root_name(manifest["sourceSha"])
    blobs = (fetch_blobs(repo, entries) if writing else
             read_payload(zf, prefix, entries, MAX_TOTAL_BYTES - used))
    for name, mode, oid, data in blobs:
        used += len(data)
        check_budget(used)
        if writing:
            zf.writestr(zipinfo(prefix + name, mode), data)
        manifest["sourceBytes"] += len(data)
        manifest["files"].append({"path": name, "mode": mode, "gitBlobSha1": oid,
                                  "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    return used


def transfer_volume(stream, target):
    digest = hashlib.sha256()
    for block in iter(lambda: stream.read(1024 * 1024), b""):
        digest.update(block)
        target.write(block)
    return digest.hexdigest()


def use_root_partition(repo, entries):
    # Only the layout depends on this estimate. payload() and snapshot() still
    # charge every Git byte, every actual nested ZIP and both metadata members.
    if not MAX_FILES < len(entries) <= 2 * MAX_FILES - 1:
        return False
    oids = "".join(oid + "\n" for _, _, oid in entries).encode("ascii")
    sizes = git(repo, "cat-file", "--batch-check=%(objectsize)", input_bytes=oids).splitlines()
    if len(sizes) != len(entries) or not all(size.isdigit() for size in sizes):
        raise ValueError("invalid-blob-size-inventory")
    return 2 * sum(map(int, sizes)) > MAX_TOTAL_BYTES


def snapshot(repo, outer, entries, manifest, writing):
    """Partition from the exact Git tree, never from untrusted manifest fields."""
    sha = manifest["sourceSha"]
    prefix = root_name(sha)
    split = "volumes" in manifest
    volume_count = (len(entries) + MAX_FILES - 1) // MAX_FILES
    paths = (["volumes/part-%02d.zip" % (i + 1) for i in range(volume_count)]
             if split else [name for name, _, _ in entries])
    direct = []
    # On read, accept historical schema 2 as well. The manifest never selects
    # files or sets limits. Validate either complete layout against the Git tree.
    if split and (use_root_partition(repo, entries) if writing else
                  prefix + entries[0][0] in outer.namelist()):
        direct = entries[:MAX_FILES - 1]  # reserve one payload slot for the continuation
        if len(entries) - len(direct) > MAX_FILES:
            raise ValueError("invalid-tree-size-or-duplicates")
        paths = ["volumes/part-02.zip"]
        manifest.update(schemaVersion=3, rootFileCount=len(direct))
    members = [name for name, _, _ in direct] + paths + ["ENGINEERING_MANIFEST.json", "ENGINEERING_README.txt"]
    if len(members) != len(set(members)):
        raise ValueError("duplicate-zip-path")
    if not writing:
        check_members(outer, [prefix + p for p in members])
    if not split:
        used = payload(repo, outer, entries, manifest, 0, writing)
    else:
        used = payload(repo, outer, direct, manifest, 0, writing) if direct else 0
        for i, path in enumerate(paths):
            start = len(direct) + i * MAX_FILES
            group = entries[start:start + MAX_FILES]
            prior = manifest["sourceBytes"]
            with tempfile.TemporaryFile() as tmp:
                if writing:
                    with zipfile.ZipFile(tmp, "w") as inner:
                        inner.comment = sha.encode("ascii")
                        used = payload(repo, inner, group, manifest, used, True)
                    size = tmp.tell()
                    used += size
                    check_budget(used)
                    tmp.seek(0)
                    member = zipinfo(prefix + path)
                    member.compress_type = zipfile.ZIP_STORED
                    with outer.open(member, "w") as dest:
                        digest = transfer_volume(tmp, dest)
                else:
                    member = checked_member(outer, prefix + path, "100644")
                    size = member.file_size
                    if member.compress_type != zipfile.ZIP_STORED or member.compress_size != size:
                        raise ValueError("invalid-volume-storage")
                    used += size
                    check_budget(used)
                    with outer.open(member) as src:
                        digest = transfer_volume(src, tmp)
                    if tmp.tell() != size:
                        raise ValueError("invalid-volume-size")
                    with zipfile.ZipFile(tmp) as inner:
                        if inner.comment != sha.encode("ascii"):
                            raise ValueError("volume-source-sha-mismatch")
                        check_members(inner, [prefix + name for name, _, _ in group])
                        used = payload(repo, inner, group, manifest, used, False)
            manifest["volumes"].append({"path": path, "firstFileIndex": start, "fileCount": len(group),
                                        "sourceBytes": manifest["sourceBytes"] - prior,
                                        "zipBytes": size, "zipSha256": digest})
    # Count the entire expanded source, every stored volume and both metadata files together.
    # Verification regenerates canonical metadata (including profile and exclusions) from Git.
    for name, data in metadata(manifest).items():
        used += len(data)
        check_budget(used)
        if writing:
            outer.writestr(zipinfo(prefix + name), data)
        else:
            member = checked_member(outer, prefix + name, "100644")
            if member.file_size != len(data) or outer.read(member) != data:
                raise ValueError("invalid-bundle-manifest-or-guide")


def build(repo, sha, output, profile="full"):
    repo, output = Path(repo).resolve(), Path(output).resolve()
    if repo == output or repo in output.parents:
        raise ValueError("archive-must-stay-outside-source-tree")
    if output.exists() or output.is_symlink():
        raise ValueError("output-already-exists")
    entries, excluded, proofs = delivery_entries(repo, sha, profile)
    manifest = manifest_for(sha, profile, entries, excluded, proofs)
    output.parent.mkdir(parents=True, exist_ok=True)
    target = output.open("xb")
    try:
        with target:
            with zipfile.ZipFile(target, "w") as zf:
                snapshot(repo, zf, entries, manifest, True)
            check_budget(target.tell())
        return verify(repo, sha, output, profile)
    except BaseException:
        output.unlink()
        raise


def verify(repo, sha, archive, profile="full"):
    entries, excluded, proofs = delivery_entries(Path(repo).resolve(), sha, profile)
    manifest = manifest_for(sha, profile, entries, excluded, proofs)
    archive = Path(archive)
    if not archive.is_file() or archive.is_symlink():
        raise ValueError("archive-not-regular-file")
    check_budget(archive.stat().st_size)
    with zipfile.ZipFile(archive) as zf:
        snapshot(repo, zf, entries, manifest, False)
    total = manifest["sourceBytes"]
    archive_digest = hashlib.sha256()
    with archive.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            archive_digest.update(block)
    return {"result": "verified", "sourceSha": sha, "gitTrackedFiles": len(entries),
            "payloadBytes": total, "zipBytes": archive.stat().st_size,
            "zipSha256": archive_digest.hexdigest(),
            "output": str(archive), "productionDeployed": False}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("build", "verify"))
    parser.add_argument("--repo", type=Path, default=Path(__file__).resolve().parents[2])
    parser.add_argument("--sha", required=True)
    parser.add_argument("--profile", choices=("full", "development", "runtime"), default="full")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args(argv)
    outcome = build(args.repo, args.sha, args.output, args.profile) if args.mode == "build" else verify(args.repo, args.sha, args.output, args.profile)
    print(json.dumps(outcome, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, zipfile.BadZipFile, subprocess.TimeoutExpired) as e:
        print("complete-engineering-bundle-failed: " + str(e), file=sys.stderr)
        sys.exit(1)
