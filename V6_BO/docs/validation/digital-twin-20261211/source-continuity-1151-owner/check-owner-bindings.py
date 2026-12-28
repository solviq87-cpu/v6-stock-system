"""Offline integrity controls for the added checkpoint only. No strategy execution."""
import gzip
import hashlib
import json
from pathlib import Path
import runpy
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
validator = runpy.run_path(str(HERE.parent / 'check_acceptance_80.py'))
predecessor = validator['owner_predecessor']
rows = json.loads((HERE / 'manifest.json').read_bytes())
assert len(rows) == 4
saved = Path.read_bytes
unpack = gzip.decompress
checked = 0
for name, row in rows.items():
    current = (validator['REPO'] / name).read_bytes()
    archive = HERE / (Path(name).name + '.gz')
    packed = archive.read_bytes()
    prior = unpack(packed)
    assert current != prior and hashlib.sha256(prior).hexdigest() == row['base']
    identities = [('audit', a) for a in row['audits']]
    if 'history' in row:
        identities.append(('history', row['history']))
    for context, identity in identities:
        assert predecessor(name, current, identity, context) == prior

        def reject(data, digest):
            try:
                predecessor(name, data, digest, context)
            except ValueError:
                return
            raise AssertionError((name, context))

        reject(prior, identity)
        reject(current + b' ', identity)
        reject(current, '0' * 64)
        for other, digest in identities:
            if other != context:
                reject(current, digest)
        for target in (archive, HERE / 'manifest.json'):
            with patch.object(Path, 'read_bytes', lambda p: saved(p) + (b' ' if p == target else b'')):
                reject(current, identity)
        with patch.object(gzip, 'decompress', lambda b: unpack(b) + b' '):
            reject(current, identity)
        checked += 1
print(json.dumps({'files': len(rows), 'verifiedBindings': checked, 'marketRuns': 0}))
