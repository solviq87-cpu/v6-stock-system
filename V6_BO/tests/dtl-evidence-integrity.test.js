'use strict';
// Original73: the existing full-regression discovery must exercise the saved
// DTL evidence checker. This does not repeat any market/strategy/pressure study.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
test('DTL original80 saved evidence remains verifiable through the full regression entry',{timeout:295000},()=>{
 const env={...process.env};delete env.V6_OPTIONAL_RESEARCH_FILE;
 const child=spawnSync(process.env.V6_NATIVE_PYTHON||'python3',[
  path.join(__dirname,'helpers/deny-network-connect.py'),process.env.V6_NATIVE_PYTHON||'python3',
  'V6_BO/tests/helpers/dtl-evidence-objects.py'
 ],{cwd:root,env,encoding:'utf8',timeout:290000,killSignal:'SIGKILL',maxBuffer:128*1024});
 assert.equal(child.error,undefined,child.error?.message);assert.equal(child.signal,null);
 assert.equal(child.status,0,child.stderr);
 const receipt=JSON.parse(child.stdout);
 assert.equal(receipt.originalItems,80);assert.equal(receipt.explicitConditions,452);
 assert.equal(receipt.projectionConsistent,true);
 assert.equal(receipt.marketComputationsExecutedByThisValidator,0);
});

test('DTL continuity rejects candidate drift, reassigned audit and damaged historical bytes',()=>{
 const child=spawnSync(process.env.V6_NATIVE_PYTHON||'python3',['-c',`
from pathlib import Path
from unittest.mock import patch
import hashlib, json, runpy
folder=Path('V6_BO/docs/validation/digital-twin-20261211')
read=runpy.run_path(str(folder/'check_acceptance_80.py'))['previous_generation']
manifest=folder/'source-continuity-1149/manifest.json'
rows=json.loads(manifest.read_bytes())
assert len(rows)==4
for name,row in rows.items():
    current=Path(name).read_bytes()
    base=read(name,current,row['audit'])
    assert base!=current
    for data,audit in [(current+b' ',row['audit']),(base,row['audit']),(current,'0'*64)]:
        try:read(name,data,audit)
        except ValueError:continue
        raise AssertionError(name)
    saved=Path.read_bytes
    with patch.object(Path,'read_bytes',lambda p:saved(p)+(b' ' if p.suffix=='.gz' else b'')):
        try:read(name,current,row['audit'])
        except ValueError:continue
        raise AssertionError(name)
# #1151 adds an intermediate source checkpoint. The older four bindings
# above must still resolve all the way back to their original generation.
latest=folder/'source-continuity-1151/manifest.json'
bindings=json.loads(latest.read_bytes())
assert len(bindings)==20
for name,row in bindings.items():
    current=Path(name).read_bytes()
    for audit in row['audits']:
        prior=read(name,current,audit)
        assert hashlib.sha256(prior).hexdigest()==rows.get(name,row)['base']
        for data,identity in [(current+b' ',audit),(prior,audit),(current,'0'*64)]:
            try:read(name,data,identity)
            except ValueError:continue
            raise AssertionError(name)
        with patch.object(Path,'read_bytes',lambda p:saved(p)+(b' ' if p.parent==latest.parent.resolve() and p.suffix=='.gz' else b'')):
            try:read(name,current,audit)
            except ValueError:continue
            raise AssertionError(name)
`],{cwd:root,encoding:'utf8'});
 assert.equal(child.status,0,child.stderr);
});
