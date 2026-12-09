"""Real Git fixtures for the upstream offline audit's pinned-byte boundary."""
import importlib.util
import os
import subprocess
import tempfile
import unittest
from pathlib import Path


MODULE = Path(__file__).resolve().parents[1] / 'scripts/audit/upstream-offline-contracts.py'
spec = importlib.util.spec_from_file_location('upstream_offline_contracts', MODULE)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class ReviewedExportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / 'repo'
        self.target = Path(self.temp.name) / 'export'
        self.root.mkdir()
        self.git('init', '-q')
        self.git('config', 'user.name', 'offline audit fixture')
        self.git('config', 'user.email', 'fixture@example.invalid')

    def git(self, *args):
        return subprocess.check_output(['git', '-C', str(self.root), *args],
                                       stderr=subprocess.DEVNULL)

    def commit(self):
        self.git('add', '.')
        self.git('commit', '-qm', 'fixture')
        return self.git('rev-parse', 'HEAD').decode().strip()

    def test_export_attributes_cannot_omit_or_transform_reviewed_blobs(self):
        (self.root / '.gitattributes').write_text('omit.py export-ignore\nmarker.py export-subst\n')
        (self.root / 'omit.py').write_bytes(b'print("reviewed")\n')
        (self.root / 'marker.py').write_bytes(b'# $Format:%H$\n')
        sha = self.commit()
        # Local attributes can also transform/omit archive contents without a commit.
        (self.root / '.git/info/attributes').write_text('marker.py export-ignore\n')
        audit.export_reviewed(self.root, sha, self.target)
        for name in ('.gitattributes', 'omit.py', 'marker.py'):
            self.assertEqual((self.target / name).read_bytes(), self.git('show', f'{sha}:{name}'))
        self.assertFalse((self.target / '.git').exists())

    def test_dirty_checkout_and_untracked_files_never_enter_export(self):
        folder = self.root / 'nested'
        folder.mkdir()
        (folder / 'binary.dat').write_bytes(b'\0\xff\n\0')
        executable = folder / 'run.sh'
        executable.write_bytes(b'#!/bin/sh\nexit 0\n')
        executable.chmod(0o755)
        (folder / 'empty.txt').write_bytes(b'')
        sha = self.commit()
        (folder / 'binary.dat').write_bytes(b'dirty')
        executable.chmod(0o644)
        (self.root / 'private.txt').write_text('not tracked')
        audit.export_reviewed(self.root, sha, self.target)
        self.assertEqual((self.target / 'nested/binary.dat').read_bytes(), b'\0\xff\n\0')
        self.assertEqual((self.target / 'nested/empty.txt').read_bytes(), b'')
        self.assertTrue(os.access(self.target / 'nested/run.sh', os.X_OK))
        self.assertFalse((self.target / 'private.txt').exists())

    def test_symlinks_are_rejected_even_when_archive_attributes_hide_them(self):
        (self.root / '.gitattributes').write_text('link export-ignore\n')
        (self.root / 'link').symlink_to('/etc/passwd')
        sha = self.commit()
        with self.assertRaises(ValueError):
            audit.export_reviewed(self.root, sha, self.target)
        self.assertFalse(self.target.exists())

    def test_wrong_pinned_head_fails_before_creating_target(self):
        (self.root / 'file').write_text('reviewed')
        self.commit()
        with self.assertRaises(ValueError):
            audit.export_reviewed(self.root, '0' * 40, self.target)
        self.assertFalse(self.target.exists())


if __name__ == '__main__':
    unittest.main()
