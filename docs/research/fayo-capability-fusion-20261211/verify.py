#!/usr/bin/env python3
"""Validate research artifacts and query fixtures, not production behavior."""
import csv,gzip,hashlib,importlib.util,json,sys,tempfile,unittest
from pathlib import Path
H=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('inventory',H/'inventory.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def rows(name):
    p=H/'evidence'/name
    if p.suffix=='.gz': return list(csv.DictReader(gzip.decompress(p.read_bytes()).decode().splitlines(),delimiter='\t'))
    return list(csv.DictReader(p.read_text().splitlines(),delimiter='\t'))
def verify_manifest(root=H):
    """Verify the published artifact set without requiring Git or importing business code."""
    root=Path(root)
    manifest=json.loads((root/'MANIFEST.json').read_text())
    if manifest.get('baseline')!=m.BASE or not isinstance(manifest.get('files'),list):
        raise ValueError('研究清单基线或结构不一致')
    seen=set()
    for row in manifest['files']:
        name=row.get('path')
        if not isinstance(name,str) or not name or name in seen or name=='MANIFEST.json':
            raise ValueError('研究清单文件身份重复或无效')
        relative=Path(name)
        if relative.is_absolute() or '..' in relative.parts:
            raise ValueError('研究清单路径必须位于附件内')
        seen.add(name)
        target=root/relative
        if not target.is_file() or target.is_symlink() or not target.resolve().is_relative_to(root.resolve()):
            raise ValueError('研究附件缺失或路径不一致: '+name)
        data=target.read_bytes()
        if row.get('bytes')!=len(data) or row.get('sha256')!=hashlib.sha256(data).hexdigest():
            raise ValueError('研究附件大小或SHA256不一致: '+name)
    # Unlisted files can otherwise silently evade evidence checks. Python cache is non-evidence.
    actual={p.relative_to(root).as_posix() for p in root.rglob('*')
            if p.is_file() and p!=root/'MANIFEST.json' and '__pycache__' not in p.parts}
    if seen!=actual:
        raise ValueError('研究清单与附件文件集合不一致')
    return len(seen)

class Contract(unittest.TestCase):
    def test_manifest_covers_actual_files_and_hashes(self):
        self.assertGreater(verify_manifest(H),0)
    def test_resolution_distinguishes_external_and_missing(self):
        self.assertEqual(m.resolve('src/a.js','./b',{'src/b.mjs'}),('src/b.mjs','literal-resolved'))
        self.assertEqual(m.resolve('src/a.js','./missing',set()),('','relative-unresolved'))
        self.assertEqual(m.resolve('src/a.js','node:fs',set()),('','external-or-alias'))
    def test_catalogue_and_all_29_combinations(self):
        caps=json.loads((H/'capabilities.json').read_text()); combos=json.loads((H/'combinations.json').read_text())
        self.assertEqual(len({c['id'] for c in caps}),len(caps)); ids={c['id'] for c in caps}
        self.assertEqual([x['id'] for x in combos],[f'FUS-{i:02}' for i in range(1,30)])
        for c in combos:
            self.assertTrue(set(c['capabilities'])<=ids)
            for key in ['scenario','output','value','required','optional','validation','owner']: self.assertTrue(c[key])
            self.assertEqual(c['runtime'],'unknown');self.assertEqual(c['actual_value'],'unknown')
    def test_all_tracked_blobs_and_resolved_edges_have_identity(self):
        assets=rows('assets.tsv.gz'); refs=rows('references.tsv.gz');summary=json.loads((H/'evidence/summary.json').read_text())
        paths={r['path'] for r in assets}
        self.assertEqual(len(assets),summary['tracked_blobs']);self.assertEqual(len(paths),len(assets))
        for a in assets: self.assertEqual(len(a['sha256']),64)
        for r in refs:
            self.assertIn(r['consumer_candidate'],paths)
            if r['resolution']=='literal-resolved': self.assertIn(r['producer_candidate'],paths)
    def test_gap_claims_never_assert_unused(self):
        for r in rows('consumer-gaps.tsv.gz'):
            self.assertEqual(int(r['non_test_literal_consumers']),0)
            self.assertEqual(r['interpretation'],'no-literal-consumer-not-proof-of-unused')
    def test_compression_and_reproducible_baseline(self):
        with tempfile.TemporaryDirectory() as t:
            out=Path(t);m.build(out)
            for p in out.iterdir(): self.assertEqual(p.read_bytes(),(H/'evidence'/p.name).read_bytes(),p.name)
if __name__=='__main__':
    if sys.argv[1:]==['--artifacts-only']:
        try: print('研究附件SHA256/大小/完整文件集合通过，共%d项；非生产认证'%verify_manifest())
        except (OSError,ValueError,KeyError,TypeError) as error:
            print(str(error),file=sys.stderr);sys.exit(1)
    else: unittest.main()
