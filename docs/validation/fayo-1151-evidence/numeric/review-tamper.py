"""Script-only negative controls. Run from the repository root."""
import json, gzip, hashlib, runpy
from pathlib import Path
from unittest.mock import patch

folder=Path('V6_BO/docs/validation/digital-twin-20261211')
read=runpy.run_path(str(folder/'check_acceptance_80.py'))['previous_generation']
name='V6_BO/src/core/review-case-contract.js'
target=Path(name)
checkpoint=folder/'source-continuity-1151-review'
manifest=checkpoint/'manifest.json'
packed=checkpoint/(target.name+'.gz')
old=folder/'source-continuity-1151'
prior=json.loads((old/'manifest.json').read_bytes())[name]
new=json.loads(manifest.read_bytes())[name]
assert new['source']=='7b30a02ad046ec3361b21680e548c22ad793abe3'
assert new['audits']==prior['audits']
sha=lambda data:hashlib.sha256(data).hexdigest()
current=target.read_bytes()
archive=packed.read_bytes()
base=gzip.decompress(archive)
assert sha(current)==new['candidate'] and sha(archive)==new['archive']
assert sha(base)==new['base']==prior['candidate']
reject=[]
def test(case, data, audit):
    try: read(name,data,audit)
    except ValueError as err: reject.append({'case':case,'guard':str(err)});return
    raise AssertionError(case)
saved=Path.read_bytes
for audit in prior['audits']:
    assert sha(read(name,current,audit))==prior['base']
    test('candidate drift',current+b' ',audit)
    test('prior source replay',base,audit)
    test('foreign audit',current,'0'*64)
    for f in [manifest,packed,old/'manifest.json',old/packed.name]:
        with patch.object(Path,'read_bytes',lambda p:saved(p)+(b' ' if p==f.resolve() else b'')):
            test('altered '+str(f),current,audit)
    unzip=gzip.decompress
    with patch.object(gzip,'decompress',lambda raw:base+b' ' if raw==archive else unzip(raw)):
        test('altered intermediate source',current,audit)
print(json.dumps(dict(audits=prior['audits'],candidate=sha(current),archive=sha(archive),predecessor=sha(base),original=prior['base'],tamperProbes=len(reject),rejected=reject),indent=2))
