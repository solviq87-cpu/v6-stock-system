#!/usr/bin/env python3
"""Validate research artifacts and query fixtures, not production behavior."""
import csv,gzip,importlib.util,json,tempfile,unittest
from pathlib import Path
H=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('inventory',H/'inventory.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def rows(name):
    p=H/'evidence'/name
    if p.suffix=='.gz': return list(csv.DictReader(gzip.decompress(p.read_bytes()).decode().splitlines(),delimiter='\t'))
    return list(csv.DictReader(p.read_text().splitlines(),delimiter='\t'))
class Contract(unittest.TestCase):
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
if __name__=='__main__': unittest.main()
