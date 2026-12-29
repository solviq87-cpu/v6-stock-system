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
import gzip, hashlib, json, runpy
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
# Test each newly reviewed checkpoint in isolation. Mutating only the
# intermediate bytes must still veto the original evidence.
receipt_file=folder/'source-continuity-1151-receipts'/'manifest.json'
receipts=json.loads(receipt_file.read_bytes())
assert set(receipts)=={'V6_BO/src/core/'+stem for stem in ('decision-model.mjs',
    'evolution-research-statistics.js','native-strategy-daily-runner.js','daily-pick-review.js')}
for name,row in receipts.items():
    current=Path(name).read_bytes()
    packed=Path(row['location'])
    assert row['base']==bindings[name]['candidate']
    assert row['audits']==bindings[name]['audits']
    assert row['source']=='181e14e3e1db80d2a77c1abe603303ed328f5272'
    live=current
    if name=='V6_BO/src/core/daily-pick-review.js':
        stage=folder/'source-continuity-1151-pick-day'
        receipt=(stage/'manifest.json').read_bytes()
        assert hashlib.sha256(receipt).hexdigest()=='e42e1e16bf8f0a8b4fc08a529b2330566d5db7b5e0603ae1c4c6fc5ddc4c7d1d'
        binding=json.loads(receipt)[name]
        assert binding['source']=='72539400fd016c3fbb8112fe151789719ee5a2a9' and binding['candidateSource']=='188457eb119800fcfed5e7e257232e466c372eef'
        assert binding['audits']==row['audits'] and binding['candidate']==hashlib.sha256(live).hexdigest()=='1429ed9eef7b7a900bc4d2e259d79ce0b3a1729a9d086a584bda1ff7d10d381a'
        archived=stage/(binding['base']+'.js.gz')
        assert binding['archive']==hashlib.sha256(archived.read_bytes()).hexdigest()=='00006fe63f28d973d74c559519b972c0ff15412bd0fbfedfbef7e184f3149ada'
        prior_engine=gzip.decompress(archived.read_bytes())
        assert hashlib.sha256(prior_engine).hexdigest()==binding['base']
        for audit in row['audits']:
            for changed in ((stage/'manifest.json').resolve(),archived.resolve()):
                with patch.object(Path,'read_bytes',lambda p:saved(p)+(b' ' if p==changed else b'')):
                    try:read(name,live,audit)
                    except ValueError:continue
                    raise AssertionError('damaged pick date checkpoint accepted')
            try:read(name,prior_engine,audit)
            except ValueError:pass
            else:raise AssertionError('previous pick engine accepted as current')
        observed=folder/'source-continuity-1151-observation'
        file=observed/'449f81b26ebe7be349f08b7bc0320eef2d49153208310689b81c3df68403922b.js.gz'
        link,=json.loads((observed/'manifest.json').read_bytes())[name]
        assert link['source']=='a58a6f6442078d0a66c7735dc355b5cb198eb7fa' and link['candidateSource']=='f5e5a7b128dbe04a22d9af8fc4b2fc44f193eb5a'
        assert link['candidate']==hashlib.sha256(prior_engine).hexdigest()=='8e3376dcba8fdc3be95c408fe4ec5c9efe3767618e0cfa34cc463779e1fdadce'
        assert link['base']==row['candidate']=='449f81b26ebe7be349f08b7bc0320eef2d49153208310689b81c3df68403922b' and link['audits']==row['audits']
        assert link['archive']==hashlib.sha256(file.read_bytes()).hexdigest()=='b60d23388cd451aefc2310ebc6613bb53aedac2441a4c50749c2139b53b23b37'
        current=gzip.decompress(file.read_bytes())
        for audit in row['audits']:
            for changed in ((observed/'manifest.json').resolve(),file.resolve()):
                with patch.object(Path,'read_bytes',lambda p:saved(p)+(b' ' if p==changed else b'')):
                    try:read(name,live,audit)
                    except ValueError:continue
                    raise AssertionError('modified decision checkpoint accepted')
            try:read(name,current,audit)
            except ValueError:pass
            else:raise AssertionError('previous decision receipt accepted as current')
    assert hashlib.sha256(current).hexdigest()==row['candidate']
    assert hashlib.sha256(gzip.decompress(packed.read_bytes())).hexdigest()==row['base']
    for audit in row['audits']:
        for changed in (receipt_file.resolve(),packed.resolve()):
            with patch.object(Path,'read_bytes',lambda p:saved(p)+(b' ' if p==changed else b'')):
                try:read(name,live,audit)
                except ValueError:continue
                raise AssertionError(name)
        try:read(name,gzip.decompress(packed.read_bytes()),audit)
        except ValueError:pass
        else:raise AssertionError('previous model accepted as current')
# The extra checkpoint must authenticate the immediately preceding source,
# not just the original audit. Damage only this generation in each probe.
checkpoint=folder/'source-continuity-1151-calendar'
pinned=json.loads((checkpoint/'manifest.json').read_bytes())
name='V6_BO/src/core/learning-outcome-integrity.js'
assert set(pinned)=={name}
row=pinned[name]
assert row['source']=='1e9469d84063fbc5449cd0c56b59e9b3d5f9d639'
assert row['candidateSource']=='4d83e93720024061b8505e5c3f62f4246ce16e48'
assert row['audits']==bindings[name]['audits']
live=Path(name).read_bytes()
observed=folder/'source-continuity-1151-observation'
history=json.loads((observed/'manifest.json').read_bytes())
assert set(history)=={name,'V6_BO/src/core/daily-pick-review.js','V6_BO/src/core/complete-workbench.js','V6_BO/src/core/factor-shadow-evolution.js'}
model='V6_BO/src/core/factor-shadow-evolution.js'
chain,=history[model]
assert chain['source']=='caed97e70dc5d2bdf9b8668de20f0ac29060bb6a' and chain['candidateSource']=='ed9dd78a10cbbfdbb3f8fddc5705a1db3ed87e69'
assert chain['candidate']==hashlib.sha256(Path(model).read_bytes()).hexdigest()=='bb9e96c689c51d221d195326e4338b99f4233e85cb01c7fcf591911898ca5b5d'
assert chain['base']=='c40715e7b258c0b7c11188668a5971627c58bc43f60dd0fe119fb20ac03717eb'
model_file=observed/'c40715e7b258c0b7c11188668a5971627c58bc43f60dd0fe119fb20ac03717eb.js.gz'
assert hashlib.sha256(model_file.read_bytes()).hexdigest()==chain['archive']=='3abece051ee0e65f88a7e443623c98ead1c52bd89ea4cbff267b62ca24ebaf11'
payload=gzip.decompress(model_file.read_bytes())
assert hashlib.sha256(payload).hexdigest()==chain['base']
assert chain['audits']==bindings[model]['audits']
for audit in chain['audits']:
    try:read(model,payload,audit)
    except ValueError:pass
    else:raise AssertionError('old model read as live')
    for target in ((observed/'manifest.json').resolve(),model_file.resolve()):
        with patch.object(Path,'read_bytes',lambda p:saved(p)+(b' ' if p==target else b'')):
            try:read(model,Path(model).read_bytes(),audit)
            except ValueError:continue
            raise AssertionError('damaged model intermediate accepted')

workbench='V6_BO/src/core/complete-workbench.js'
link,=history[workbench]
prior=json.loads((folder/'source-continuity-1151-integration'/'manifest.json').read_bytes())[workbench]
assert link['source']=='4d0ae39283b1716f53f629d85f9d3ba80c0bf4d0' and link['candidateSource']=='8685097ee6db6863888415368648e860ce4c50ad'
assert link['base']==prior['candidate']=='88faa8ca54848f6921f5182873122759188c90b06301f02a4ebc0975f84072ad' and link['audits']==prior['audits']
file=observed/'88faa8ca54848f6921f5182873122759188c90b06301f02a4ebc0975f84072ad.js.gz'
assert link['archive']==hashlib.sha256(file.read_bytes()).hexdigest()=='df26e033933ee33999da98e1e35c5c6c1a162ed4b5689025e01bd1a024a6338a'
current=Path(workbench).read_bytes()
assert link['candidate']==hashlib.sha256(current).hexdigest()=='f822f6b87d5f1e9c58cf6d92bd38399b3215231268cfa85e1aca8418f8de9c9f'
older=gzip.decompress(file.read_bytes())
assert hashlib.sha256(older).hexdigest()==link['base']
for audit in link['audits']:
    for changed in ((observed/'manifest.json').resolve(),file.resolve()):
        with patch.object(Path,'read_bytes',lambda p:saved(p)+(b' ' if p==changed else b'')):
            try:read(workbench,current,audit)
            except ValueError:continue
            raise AssertionError('modified workbench checkpoint accepted')
    try:read(workbench,older,audit)
    except ValueError:pass
    else:raise AssertionError('prior workbench accepted as current')

links=history[name]
assert len(links)==2 and links[0]['base']=='b16eb1229cbf8ffa58bac2fe37d82b846fcbed6a2b6ec0c74a196a291d3d71ed'
assert links[0]['candidate']=='f2a08b8faf3ee17f088fa9bd18f2e172288a63023ac18dc01443e9e26a92c3a2'
assert links[-1]['candidate']=='f951652c6245c5b8534c581c9a7e01c64dca11982e89458359f7d01b51575b40'
assert links[0]['source']=='bf4e25982794cfa68e1776142f69df6786b40b49'
assert links[0]['candidateSource']=='31d5adaf82bd3532858128062ee3e64e5dc90465'
assert links[-1]['candidateSource']=='6f2c8d56fb290245df0debb89eacb670701cc746'
assert links[1]['base']==links[0]['candidate'] and links[1]['source']==links[0]['candidateSource']
source=live
for index,item in reversed(list(enumerate(links))):
    assert item['audits']==row['audits']
    assert hashlib.sha256(source).hexdigest()==item['candidate']
    frozen=observed/(item['base']+'.js.gz')
    saved_bytes=frozen.read_bytes()
    assert hashlib.sha256(saved_bytes).hexdigest()==item['archive']
    source=gzip.decompress(saved_bytes)
    assert hashlib.sha256(source).hexdigest()==item['base']
    for audit in item['audits']:
        try:read(name,source,audit)
        except ValueError:pass
        else:raise AssertionError('old observation source accepted as current')
        for changed in (frozen.resolve(),(observed/'manifest.json').resolve()):
            with patch.object(Path,'read_bytes',lambda p:saved(p)+(b' ' if p==changed else b'')):
                try:read(name,live,audit)
                except ValueError:continue
                raise AssertionError('damaged observed input')
        unpack=gzip.decompress
        with patch.object(gzip,'decompress',lambda b:source+b' ' if b==saved_bytes else unpack(b)):
            try:read(name,live,audit)
            except ValueError:pass
            else:raise AssertionError('damaged observed predecessor')
active=source
link=runpy.run_path(str(folder/'check_acceptance_80.py'))['integration_predecessor']
current=link(name,live,row['audits'][0])
try:link(name,active,row['audits'][0])
except ValueError:pass
else:raise AssertionError('old integration bypassed active receipt check')
assert current!=active
assert hashlib.sha256(active).hexdigest()==json.loads((folder/'source-continuity-1151-integration'/'manifest.json').read_bytes())[name]['candidate']
packed=(checkpoint/(Path(name).name+'.gz')).read_bytes()
prior=gzip.decompress(packed)
assert hashlib.sha256(current).hexdigest()==row['candidate']
assert hashlib.sha256(packed).hexdigest()==row['archive']
assert hashlib.sha256(prior).hexdigest()==row['base']==bindings[name]['candidate']
calendar_candidate=current
current=live
for audit in row['audits']:
    try:read(name,calendar_candidate,audit)
    except ValueError:pass
    else:raise AssertionError('prior calendar candidate accepted as current')
    assert hashlib.sha256(read(name,current,audit)).hexdigest()==rows[name]['base']
    for data,identity in [(prior,audit),(current+b' ',audit),(current,'0'*64)]:
        try:read(name,data,identity)
        except ValueError:continue
        raise AssertionError('unbound calendar input')
    for filename in ('manifest.json',Path(name).name+'.gz'):
        changed=(checkpoint/filename).resolve()
        with patch.object(Path,'read_bytes',lambda p:saved(p)+(b' ' if p==changed else b'')):
            try:read(name,current,audit)
            except ValueError:continue
            raise AssertionError(filename)
    gzip_decompress=gzip.decompress
    with patch.object(gzip,'decompress',lambda b:prior+b' ' if b==packed else gzip_decompress(b)):
        try:read(name,current,audit)
        except ValueError:continue
        raise AssertionError('damaged intermediate source')
`],{cwd:root,encoding:'utf8'});
 assert.equal(child.status,0,child.stderr);
});
