import hashlib
import importlib.util
import json
from pathlib import Path
import platform
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/verify-offline-dependencies.py"
SPEC = importlib.util.spec_from_file_location("offline_kit", SCRIPT)
KIT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(KIT)
# Git blob comparison is byte-exact. Text writes would create CRLF on Windows
# while autocrlf commits LF, making an otherwise valid fixture fail closed.
SOURCE_CONTRACT = b"fixture source contract\n"


class OfflineKitTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.source, self.kit = root / "source", root / "kit"
        self.source.mkdir()
        self.kit.mkdir()
        self.git("init", "-q")
        for name in KIT.CONTRACTS:
            f = self.source / name
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_bytes(SOURCE_CONTRACT)
            target = self.kit / "source-contract" / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(f.read_bytes())
        self.git("add", ".")
        self.git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "fixture")
        self.sha = self.git("rev-parse", "HEAD").strip()
        self.artifact = self.kit / "artifact.whl"
        self.artifact.write_bytes(b"fixture bytes, not a real Python package")
        self.manifest = {"schemaVersion": 1, "sourceSha": self.sha,
                         "platform": {"system": platform.system(), "machine": platform.machine(),
                                      "python": f"{sys.version_info.major}.{sys.version_info.minor}"},
                         "files": []}
        for f in sorted(self.kit.rglob("*")):
            if f.is_file():
                self.manifest["files"].append({"path": f.relative_to(self.kit).as_posix(),
                                                "bytes": f.stat().st_size, "sha256": KIT.digest(f)})
        self.write_manifest()

    def git(self, *args):
        return subprocess.run(["git", "-C", str(self.source), *args], check=True,
                              capture_output=True, text=True).stdout

    def write_manifest(self):
        self.file = self.kit / "manifest.json"
        self.file.write_text(json.dumps(self.manifest))
        self.expected = KIT.digest(self.file)

    def verify(self, **kwargs):
        return KIT.verify(self.kit, self.expected, self.source, **kwargs)

    def test_valid_kit_is_readonly_and_confers_no_permissions(self):
        before = {f: f.read_bytes() for f in self.kit.rglob("*") if f.is_file()}
        result = self.verify(require_compatible=True)
        self.assertTrue(result["verified"])
        self.assertFalse(result["installed"])
        self.assertFalse(result["productionApproved"])
        self.assertFalse(result["financialDataPermissionCertified"])
        self.assertEqual(before, {f: f.read_bytes() for f in self.kit.rglob("*") if f.is_file()})

    def test_artifact_tamper_and_truncation_are_rejected(self):
        for data in [b"replaced", b""]:
            self.artifact.write_bytes(data)
            with self.assertRaisesRegex(ValueError, "kit-file-digest-mismatch"):
                self.verify()

    def test_external_manifest_pin_cannot_be_self_certified(self):
        self.file.write_text(self.file.read_text() + " ")
        with self.assertRaisesRegex(ValueError, "manifest-digest-mismatch"):
            self.verify()

    def test_git_and_working_source_contracts_are_both_bound(self):
        f = self.source / KIT.CONTRACTS[0]
        f.write_text("drifted")
        with self.assertRaisesRegex(ValueError, "working-source-contract-mismatch"):
            self.verify()
        f.write_bytes(SOURCE_CONTRACT)
        self.manifest["sourceSha"] = "0" * 40
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "git-source-contract-mismatch"):
            self.verify()

    def test_unsafe_paths_and_boolean_sizes_fail_closed(self):
        entry = self.manifest["files"][0]
        for name in ["../outside", "/absolute", "C:/windows", "a/../b", "a\\b"]:
            entry["path"] = name
            self.write_manifest()
            with self.assertRaisesRegex(ValueError, "unsafe-kit-path"):
                self.verify()
        entry["path"], entry["bytes"] = "artifact.whl", True
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "invalid-kit-file-contract"):
            self.verify()

    def test_unlisted_files_and_symlinks_are_rejected(self):
        extra = self.kit / "extra"
        extra.write_text("unlisted")
        with self.assertRaisesRegex(ValueError, "unlisted-or-missing"):
            self.verify()
        extra.unlink()
        self.artifact.unlink()
        self.artifact.symlink_to(self.source / KIT.CONTRACTS[0])
        with self.assertRaisesRegex(ValueError, "symlink-in-kit"):
            self.verify()

    def test_wrong_platform_is_inspectable_but_not_installable(self):
        self.manifest["platform"]["machine"] = "unsupported-fixture"
        self.write_manifest()
        self.assertFalse(self.verify()["recipePlatformCompatible"])
        with self.assertRaisesRegex(ValueError, "platform-mismatch"):
            self.verify(require_compatible=True)

    def test_duplicate_json_and_file_entries_are_rejected(self):
        self.file.write_text(self.file.read_text().replace('"schemaVersion": 1', '"schemaVersion": 1, "schemaVersion": 1'))
        self.expected = KIT.digest(self.file)
        with self.assertRaisesRegex(ValueError, "duplicate-json-key"):
            self.verify()
        self.manifest["files"].append(dict(self.manifest["files"][0]))
        self.write_manifest()
        with self.assertRaisesRegex(ValueError, "duplicate-or-reserved"):
            self.verify()


if __name__ == "__main__":
    unittest.main()
