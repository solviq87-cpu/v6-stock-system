"""Reconcile the new source checkpoint with the unchanged 80-item audit chain."""
import gzip
import hashlib
import json
from pathlib import Path
import runpy
from unittest.mock import patch

here = Path(__file__).resolve().parent
validator = runpy.run_path(str(here.parent / 'check_acceptance_80.py'))
root = validator['REPO']
previous = validator['previous_generation']
current_link = validator['research_predecessor']
manifest = here / 'manifest.json'
rows = json.loads(manifest.read_bytes())
assert len(rows) == 4
ledger = json.loads((here.parent / 'acceptance-80.json').read_bytes())
bindings = {name: {} for name in rows}
digest = lambda b: hashlib.sha256(b).hexdigest()
for desc in [ledger['capabilityAcceptance20261212'], *ledger['capabilityAcceptanceFollowups20261212']]:
    raw = (root / desc['path']).read_bytes()
    identity = digest(raw)
    assert identity == desc['sha256']
    for item in json.loads(raw)['bindings']:
        if item['path'] in bindings:
            bindings[item['path']][identity] = item['sha256']
identities = set().union(*bindings.values())
saved = Path.read_bytes
unpack = gzip.decompress
verified = rejected = 0
for name, row in rows.items():
    current = (root / name).read_bytes()
    archive = here / (Path(name).name + '.gz')
    prior = unpack(archive.read_bytes())
    assert current != prior and digest(prior) == row['base']
    assert sorted(bindings[name]) == sorted(row['audits'])
    for identity, original in bindings[name].items():
        assert current_link(name, current, identity) == prior
        intermediate = previous(name, current, identity)
        if name.endswith('/research-interaction-workbench.js'):
            spec = ledger['historicalInteractionWorkbenchBindings20261217']
            raw = (root / spec['path']).read_bytes()
            assert digest(raw) == spec['sha256']
            metadata = json.loads(raw)
            assert digest(intermediate) == metadata['current']['sha256']
            intermediate = unpack((root / metadata['archive']).read_bytes())
        assert digest(intermediate) == original
        verified += 1

        def reject(data, audit):
            global rejected
            try:
                previous(name, data, audit)
            except ValueError:
                rejected += 1
                return
            raise AssertionError((name, audit))

        reject(prior, identity)
        reject(current + b' ', identity)
        reject(current, '0' * 64)
        for other in identities - bindings[name].keys():
            reject(current, other)
        for target in (manifest, archive):
            with patch.object(Path, 'read_bytes', lambda p: saved(p) + (b' ' if p == target else b'')):
                reject(current, identity)
        with patch.object(gzip, 'decompress', lambda b: unpack(b) + b' '):
            reject(current, identity)
assert verified == 5 and rejected == 43
print(json.dumps({'files': len(rows), 'verifiedBindings': verified, 'tamperControls': rejected, 'marketRuns': 0}))
