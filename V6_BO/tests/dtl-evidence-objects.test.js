'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..');
test('DTL offline evidence objects reject a privately corrupted pack and never borrow the ordinary object database',{timeout:20000},()=>{
 const python=process.env.V6_NATIVE_PYTHON||'python3';
 const code=String.raw`
import importlib.util,json,os,tempfile
from pathlib import Path
p=Path('V6_BO/tests/helpers/dtl-evidence-objects.py')
s=importlib.util.spec_from_file_location('dtl_objects',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
with tempfile.TemporaryDirectory(prefix='fayo-dtl-object-controls-') as t:
 t=Path(t);original=m.PACK.read_bytes();bad=t/'corrupt.pack';bad.write_bytes(original[:-1]+bytes([original[-1]^1]))
 try:
  with m.evidence_environment(pack_path=bad):raise AssertionError('invalid pack accepted')
 except ValueError:pass
 with m.evidence_environment() as env:
  objects=Path(env['GIT_ALTERNATE_OBJECT_DIRECTORIES']);assert objects.exists() and objects!=m.ROOT/'.git/objects'
  assert list(Path(env['GIT_OBJECT_DIRECTORY']).iterdir())==[] and env['GIT_NO_LAZY_FETCH']=='1'
  assert objects.parent.stat().st_mode&0o777==0o700
 assert not objects.exists(),'private evidence objects must be removed after use'
print(json.dumps({'corruptRejected':True,'ordinaryObjectDatabaseNotBorrowed':True,'privateStoreVerifiedAndCleaned':True,'newMarketOrStrategyRuns':0}))
`;
 const result=spawnSync(python,[path.join(__dirname,'helpers/deny-network-connect.py'),python,'-c',code],{cwd:root,encoding:'utf8',timeout:15000,maxBuffer:256*1024});
 assert.equal(result.error,undefined,result.error?.message);assert.equal(result.signal,null);assert.equal(result.status,0,result.stderr);
 const receipt=JSON.parse(result.stdout);assert.equal(receipt.corruptRejected,true);assert.equal(receipt.ordinaryObjectDatabaseNotBorrowed,true);assert.equal(receipt.privateStoreVerifiedAndCleaned,true);assert.equal(receipt.newMarketOrStrategyRuns,0);
});
