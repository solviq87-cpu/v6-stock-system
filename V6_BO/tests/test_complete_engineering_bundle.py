"""Offline, fixture-only tests for the immutable complete-source bundle."""
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest import mock
import zipfile

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts' / 'build-complete-engineering-bundle.py'
spec = importlib.util.spec_from_file_location('bundle', SCRIPT)
bundle = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bundle)


def git(root, *args):
    return subprocess.run(['git', '-C', str(root), *args], check=True,
                          capture_output=True, text=True).stdout.strip()


class BundleTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.base = Path(self.tmp.name)
        self.repo = self.base / 'src'
        self.repo.mkdir()
        git(self.repo, 'init', '-q')
        git(self.repo, 'config', 'user.email', 'fixture@example.invalid')
        git(self.repo, 'config', 'user.name', 'Fixture')
        for name in bundle.REQUIRED:
            target = self.repo / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(('fixture ' + name + '\n').encode())
        (self.repo / 'V6_BO' / 'src' / 'strategy' / 'origin.js').parent.mkdir(parents=True, exist_ok=True)
        (self.repo / 'V6_BO' / 'src' / 'strategy' / 'origin.js').write_bytes(b"exports.trading = false;\n")
        git(self.repo, 'add', '.')
        git(self.repo, 'commit', '-qm', 'baseline')
        self.first = git(self.repo, 'rev-parse', 'HEAD')
        self.out = self.base / 'full.zip'

    def test_complete_original_revision_and_reproducible(self):
        (self.repo / 'V6_BO/public/research.html').write_text('new uncommitted page', encoding='utf-8')
        (self.repo / 'V6_BO/data').mkdir()
        (self.repo / 'V6_BO/data/secret').write_text('private runtime data')
        result = bundle.build(self.repo, self.first, self.out)
        self.assertEqual(result['result'], 'verified')
        self.assertEqual(result['gitTrackedFiles'], len(bundle.REQUIRED) + 1)
        with zipfile.ZipFile(self.out) as zf:
            restored = zf.read(bundle.root_name(self.first) + 'V6_BO/public/research.html')
            self.assertEqual(restored, b'fixture V6_BO/public/research.html\n')
            self.assertFalse(any('/data/' in path for path in zf.namelist()))
        second = self.base / 'again.zip'
        self.assertEqual(bundle.build(self.repo, self.first, second)['zipSha256'], result['zipSha256'])

    def test_delivery_profiles_keep_original_bytes_and_restore_index(self):
        for name in ('archive/original.js', 'docs/validation/original-failure.log',
                     'V6_BO/config/push-rules/approved.json', 'V6_BO/src/model/weights.bin'):
            target = self.repo / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(('original ' + name).encode())
        git(self.repo, 'add', '.')
        git(self.repo, 'commit', '-qm', 'delivery fixture')
        sha = git(self.repo, 'rev-parse', 'HEAD')
        for profile in ('full', 'development', 'runtime'):
            output = self.base / (profile + '.zip')
            result = bundle.build(self.repo, sha, output, profile)
            self.assertEqual(result['sourceSha'], sha)
            with zipfile.ZipFile(output) as archive:
                prefix = bundle.root_name(sha)
                self.assertEqual(archive.read(prefix + 'V6_BO/src/model/weights.bin'),
                                 b'original V6_BO/src/model/weights.bin')
                self.assertEqual(archive.read(prefix + 'V6_BO/config/push-rules/approved.json'),
                                 b'original V6_BO/config/push-rules/approved.json')
                self.assertEqual(prefix + 'archive/original.js' in archive.namelist(), profile == 'full')
                if profile != 'full':
                    import json
                    manifest = json.loads(archive.read(prefix + 'ENGINEERING_MANIFEST.json'))
                    self.assertEqual(manifest['restoreFrom']['sourceSha'], sha)
                    self.assertTrue(any(row['path'] == 'archive/original.js' for row in manifest['excluded']))
                self.assertEqual(prefix + 'docs/validation/original-failure.log' in archive.namelist(), profile != 'runtime')
            bundle.verify(self.repo, sha, output, profile)
            if profile != 'full':
                with self.assertRaises(ValueError):
                    bundle.verify(self.repo, sha, output, 'full')


    def test_detects_tampered_content_and_missing_path(self):
        bundle.build(self.repo, self.first, self.out)
        mutated = self.base / 'tampered.zip'
        with zipfile.ZipFile(self.out) as source, zipfile.ZipFile(mutated, 'w') as target:
            for n in source.namelist():
                data = source.read(n)
                if n.endswith('V6_BO/public/research.html'):
                    data += b'tamper'
                target.writestr(n, data)
        with self.assertRaisesRegex(ValueError, 'zip-mode-or-size|zip-payload-mismatch'):
            bundle.verify(self.repo, self.first, mutated)
        missing = self.base / 'missing.zip'
        with zipfile.ZipFile(self.out) as source, zipfile.ZipFile(missing, 'w') as target:
            for n in source.namelist():
                if n.endswith('V6_BO/public/research.html'):
                    continue
                target.writestr(n, source.read(n))
        with self.assertRaisesRegex(ValueError, 'incomplete-or-extra'):
            bundle.verify(self.repo, self.first, missing)

    def test_rejects_private_git_tracked_files(self):
        (self.repo / '.env').write_text('secret')
        git(self.repo, 'add', '.env')
        git(self.repo, 'commit', '-qm', 'unsafe')
        sha = git(self.repo, 'rev-parse', 'HEAD')
        with self.assertRaisesRegex(ValueError, 'private-path-tracked'):
            bundle.build(self.repo, sha, self.out)
        self.assertFalse(self.out.exists())

    def test_hithink_and_local_recovery_files_are_not_engineering_source(self):
        for name in ('V6_BO/config/hithink-finance/credentials.env', 'src/Credentials.ENV.bak',
                     'V6_BO/.config.json.01994e5e-4d9b-7000-8101-8adbf084c290.bak',
                     'V6_BO/.access.json.0b171495-e050-4552-b22d-04288761d503.tmp',
                     'V6_BO/holdings.json.corrupt-100', 'V6_BO/news.json', 'V6_BO/news.json.bak',
                     'V6_BO/holdings.json.pending', 'V6_BO/holdings.json.guard',
                     'V6_BO/.holdings_bak/holdings_snapshot.json', 'V6_BO/.holdings_push.json',
                     'V6_BO/..holdings_ops.json.recovery.bak', 'V6_BO/.holdings.json.pending.stage.tmp',
                     'V6_BO/.news.json-fc9867.tmp', 'V6_BO/run/owner-setup-token'):
            with self.subTest(name=name), self.assertRaisesRegex(ValueError, 'private-path-tracked'):
                bundle.check_path(name)
        for source in ('.env.example', 'V6_BO/config/data-source-catalog.json', 'V6_BO/scripts/configure-hithink-key.py'):
            self.assertEqual(bundle.check_path(source), source)

    def test_rejects_nonexact_revision_and_output_inside_repo(self):
        with self.assertRaisesRegex(ValueError, 'full-source-sha-required'):
            bundle.build(self.repo, 'HEAD', self.out)
        with self.assertRaisesRegex(ValueError, 'outside-source-tree'):
            bundle.build(self.repo, self.first, self.repo / 'release.zip')

    def test_detects_changed_snapshot_reference(self):
        bundle.build(self.repo, self.first, self.out)
        (self.repo / 'V6_BO' / 'public' / 'research.html').write_text('new version')
        git(self.repo, 'add', '.')
        git(self.repo, 'commit', '-qm', 'next')
        newer = git(self.repo, 'rev-parse', 'HEAD')
        with self.assertRaisesRegex(ValueError, 'incomplete-or-extra|manifest-tree-disagreement|invalid-bundle-manifest'):
            bundle.verify(self.repo, newer, self.out)

    def add_index_files(self, count):
        # Real Git tree entries at the production boundary, without 12000 working files.
        oid = git(self.repo, 'rev-parse', 'HEAD:AGENTS.md')
        rows = ''.join(f'100755 {oid}\tzzfixture/{i:05d}\n' for i in range(count))
        subprocess.run(['git', '-C', str(self.repo), 'update-index', '--index-info'],
                       input=rows, text=True, check=True)
        git(self.repo, 'commit', '-qm', 'volume boundary')
        return git(self.repo, 'rev-parse', 'HEAD')

    def test_flat_boundary_and_bounded_tree(self):
        sha = self.add_index_files(bundle.MAX_FILES - len(bundle.REQUIRED) - 1)
        result = bundle.build(self.repo, sha, self.out)
        self.assertEqual(result['gitTrackedFiles'], 12000)
        with zipfile.ZipFile(self.out) as zf:
            manifest = json.loads(zf.read(bundle.root_name(sha) + 'ENGINEERING_MANIFEST.json'))
            self.assertEqual(manifest['schemaVersion'], 1)
            self.assertNotIn('volumes', manifest)
        overflow = self.add_index_files(24001 - len(bundle.REQUIRED) - 1)
        with self.assertRaisesRegex(ValueError, 'invalid-tree-size'):
            bundle.tree_files(self.repo, overflow)

    def test_root_partition_keeps_exact_source_and_combined_budget(self):
        (self.repo / '000-first.txt').write_bytes(b'X' * 100000)
        git(self.repo, 'add', '.')
        git(self.repo, 'commit', '-qm', 'large fixture')
        sha = git(self.repo, 'rev-parse', 'HEAD')
        prefix = bundle.root_name(sha)
        limit = len(bundle.REQUIRED) + 1
        with mock.patch.object(bundle, 'MAX_FILES', limit), mock.patch.object(bundle, 'MAX_TOTAL_BYTES', 160000):
            receipt = bundle.build(self.repo, sha, self.out)
            with zipfile.ZipFile(self.out) as zf:
                members = {item.filename: zf.read(item) for item in zf.infolist()}
            doc = json.loads(members[prefix + 'ENGINEERING_MANIFEST.json'])
            self.assertEqual(doc['schemaVersion'], 3)
            self.assertEqual(doc['rootFileCount'], limit - 1)
            self.assertEqual(doc['volumes'][0]['firstFileIndex'], limit - 1)
            self.assertEqual(doc['volumes'][0]['fileCount'], 2)
            self.assertEqual(members[prefix + '000-first.txt'], b'X' * 100000)
            charged = receipt['payloadBytes'] + sum(len(members[prefix + x]) for x in
                ['volumes/part-02.zip', 'ENGINEERING_MANIFEST.json', 'ENGINEERING_README.txt'])
            with mock.patch.object(bundle, 'MAX_TOTAL_BYTES', charged - 1):
                with self.assertRaisesRegex(ValueError, 'total-source-too-large'):
                    bundle.verify(self.repo, sha, self.out)
            for name in ['000-first.txt', 'volumes/part-02.zip']:
                bad = self.base / 'bad.zip'
                with zipfile.ZipFile(bad, 'w') as zf:
                    for key, data in members.items():
                        if key != prefix + name:
                            zf.writestr(bundle.zipinfo(key), data)
                with self.assertRaisesRegex(ValueError, 'incomplete-or-extra'):
                    bundle.verify(self.repo, sha, bad)

    def test_split_source_and_reject_incomplete_or_forged_volumes(self):
        sha = self.add_index_files(bundle.MAX_FILES - len(bundle.REQUIRED))
        output = bundle.build(self.repo, sha, self.out)
        self.assertEqual(output['gitTrackedFiles'], 12001)
        self.assertFalse(output['productionDeployed'])
        prefix = bundle.root_name(sha)
        key = prefix + 'ENGINEERING_MANIFEST.json'
        with zipfile.ZipFile(self.out) as zf:
            parts = {name: zf.read(name) for name in zf.namelist()}
            stored = sum(m.file_size for m in zf.infolist())
        manifest = json.loads(parts[key])
        self.assertEqual(manifest['schemaVersion'], 2)
        self.assertEqual([v['fileCount'] for v in manifest['volumes']], [12000, 1])
        self.assertEqual([v['firstFileIndex'] for v in manifest['volumes']], [0, 12000])
        first, last = [prefix + v['path'] for v in manifest['volumes']]
        paths = []
        for part in (first, last):
            with zipfile.ZipFile(io.BytesIO(parts[part])) as inner:
                self.assertEqual(inner.comment, sha.encode())
                paths.extend(inner.namelist())
        self.assertEqual(paths, [prefix + p for p in sorted(git(self.repo, 'ls-tree', '-r', '--name-only', sha).splitlines())])
        self.assertEqual(manifest['files'][-1]['mode'], '100755')
        with self.assertRaises(ValueError):
            bundle.verify(self.repo, sha, self.out, 'development')
        # Tighten only the fixture budget to prove the last metadata byte is charged.
        with mock.patch.object(bundle, 'MAX_TOTAL_BYTES', stored + output['payloadBytes'] - 1):
            with self.assertRaisesRegex(ValueError, 'total-source-too-large'):
                bundle.verify(self.repo, sha, self.out)

        def reject(items, reason):
            bad = self.base / 'mutated.zip'
            with zipfile.ZipFile(bad, 'w') as target:
                for name, data in items:
                    member = bundle.zipinfo(name)
                    if name.endswith('.zip'):
                        member.compress_type = zipfile.ZIP_STORED
                    target.writestr(member, data)
            with self.assertRaisesRegex(ValueError, reason):
                bundle.verify(self.repo, sha, bad)

        reject([(p, b) for p, b in parts.items() if p != last], 'incomplete-or-extra')
        reject({**parts, first: parts[last], last: parts[first]}.items(), 'incomplete-or-extra')
        reject({**parts, prefix + 'volumes/part-03.zip': parts[last]}.items(), 'incomplete-or-extra')
        with self.assertWarnsRegex(UserWarning, 'Duplicate name'):
            reject([*parts.items(), (last, parts[last])], 'duplicate-zip-path')
        manifest['volumes'][-1]['zipSha256'] = '0' * 64
        reject({**parts, key: bundle.canonical(manifest)}.items(), 'invalid-bundle-manifest')
        with zipfile.ZipFile(io.BytesIO(parts[last])) as inner:
            original = inner.read(paths[-1])
        for path, mode, data, comment, reason in (
                (paths[-1], '100755', original, b'0' * 40, 'volume-source-sha-mismatch'),
                (paths[-2], '100755', original, sha.encode(), 'incomplete-or-extra'),
                (paths[-1], '100644', original, sha.encode(), 'zip-mode-or-size'),
                (paths[-1], '100755', b'X' * len(original), sha.encode(), 'zip-payload-mismatch')):
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, 'w') as inner:
                inner.comment = comment
                inner.writestr(bundle.zipinfo(path, mode), data)
            reject({**parts, last: buf.getvalue()}.items(), reason)


if __name__ == '__main__':
    unittest.main()
