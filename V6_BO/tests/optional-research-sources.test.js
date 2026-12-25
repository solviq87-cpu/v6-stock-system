'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {optionalResearchView:read}=require('../src/core/optional-research-view');const now=Date.parse('2026-11-06T08:00:00Z');
function fixture(){return {schemaVersion:1,mode:'optional-research-sources',code:'600519',observedAt:now,canTrade:false,verifiedLive:false,sources:[{provider:'mootdx',status:'unavailable'},{provider:'efinance',status:'observed',data:{bars:[],secret:'SDK_PRIVATE_SENTINEL'}},{provider:'cninfo',status:'observed',data:{announcements:[{id:'123',code:'600519',title:'<img>公告',publishedAt:now-1000,url:'https://static.cninfo.com.cn/finalpage/2026-11-06/123.PDF',direction:'buy'}]}}]};}
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'optional-sources-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'evidence.json');}
test('optional research projection retains upstream and forces neutral announcements without leaking SDK raw records',t=>{const file=setup(t);fs.writeFileSync(file,JSON.stringify(fixture()));const r=read(file,now);assert.equal(r.sources[1].upstream,'eastmoney');assert.equal(r.announcements[0].direction,'中性');assert.equal(r.canTrade,false);assert.ok(!JSON.stringify(r).includes('SDK_PRIVATE_SENTINEL'));});
test('unknown duplicate providers, stale and future snapshots reject',t=>{const file=setup(t);for(const change of [x=>x.sources[0].provider='evil',x=>x.sources[0].provider='efinance',x=>x.observedAt=now+1,x=>x.observedAt=now-86400001]){const x=fixture();change(x);fs.writeFileSync(file,JSON.stringify(x));assert.equal(read(file,now).status,'invalid-or-stale');}});
test('future announcements, unsafe document links and mismatched stock codes reject',t=>{const file=setup(t);for(const change of [x=>x.publishedAt=now+1,x=>x.url='https://evil.example/123.PDF',x=>x.code='000001']){const x=fixture();change(x.sources[2].data.announcements[0]);fs.writeFileSync(file,JSON.stringify(x));assert.equal(read(file,now).status,'invalid-or-stale');}});
const py=process.env.V6_NATIVE_PYTHON||'python3',script=path.resolve(__dirname,'../scripts/optional-research-sources.py');
test('Python CNINFO normalizer drops other securities, preserves original document and rejects future/path injection',()=>{const code=`import runpy\nn=runpy.run_path(${JSON.stringify(script)})\na={'secCode':'600519','announcementId':'123','announcementTime':1000,'adjunctUrl':'finalpage/2026-11-06/123.PDF','announcementTitle':'<b>公告</b>'}\nr=n['announcements']({'announcements':[a,dict(a,secCode='000001')]},'600519',2000)\nassert len(r)==1 and r[0]['title']=='公告' and r[0]['firstObservedAt']==2000\nfor bad in [dict(a,announcementTime=3000),dict(a,adjunctUrl='../../secret'),dict(a,announcementId='987')]:\n try: n['announcements']({'announcements':[bad]},'600519',2000)\n except ValueError: pass\n else: raise AssertionError('accepted invalid')\n`;const r=spawnSync(py,['-c',code],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);});
test('Python publication refuses existing evidence without changing original bytes',t=>{const file=setup(t);const code=`import runpy\nn=runpy.run_path(${JSON.stringify(script)})\np=${JSON.stringify(file)}\nn['publish'](p,{'first':True})\nb=open(p,'rb').read()\ntry: n['publish'](p,{'second':True})\nexcept FileExistsError: pass\nelse: raise AssertionError('overwritten')\nassert open(p,'rb').read()==b\n`;const r=spawnSync(py,['-c',code],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.deepEqual(fs.readdirSync(path.dirname(file)),[path.basename(file)]);});
test('Python directory sync is Windows-bounded and preserves every other I/O failure',()=>{
 const code=`import errno,runpy\nfrom unittest.mock import patch\nn=runpy.run_path(${JSON.stringify(script)})\nsync=n['sync_directory']\nsupported=(errno.EACCES,errno.EPERM,errno.EINVAL,errno.EISDIR)\nfor platform in ('win32','linux'):\n for value in supported+(errno.EIO,):\n  tolerated=platform=='win32' and value in supported\n  with patch.object(n['sys'],'platform',platform),patch.object(n['os'],'open',side_effect=OSError(value,'fixture-open')):\n   try: result=sync('unused')\n   except OSError as e: assert not tolerated and e.errno==value\n   else: assert tolerated and result is False\n  with patch.object(n['sys'],'platform',platform),patch.object(n['os'],'open',return_value=17),patch.object(n['os'],'fsync',side_effect=OSError(value,'fixture-fsync')),patch.object(n['os'],'close') as close:\n   try: result=sync('unused')\n   except OSError as e: assert not tolerated and e.errno==value\n   else: assert tolerated and result is False\n   close.assert_called_once_with(17)\nwith patch.object(n['sys'],'platform','linux'),patch.object(n['os'],'open',return_value=23),patch.object(n['os'],'fsync') as fsync,patch.object(n['os'],'close') as close:\n assert sync('unused') is True\n fsync.assert_called_once_with(23)\n close.assert_called_once_with(23)\n`;
 const r=spawnSync(py,['-c',code],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);
});
test('collector rejects unsupported stock and future query before importing optional dependencies',()=>{const r=spawnSync(py,[script,'--code','../../secret','--start','2026-11-01','--end','2099-01-01','--output','/no/write'],{encoding:'utf8',timeout:5000});assert.equal(r.status,1);assert.ok(!r.stderr.includes('Traceback'));});

test('CNINFO keeps the publication clock separate from conservative local availability for old and new reports',t=>{
 const file=setup(t);
 for(const schemaVersion of [1,2]){
  const report=fixture();report.schemaVersion=schemaVersion;
  const row=report.sources[2].data.announcements[0];
  if(schemaVersion===2)row.firstObservedAt=now-100;
  fs.writeFileSync(file,JSON.stringify(report));
  const [entry]=read(file,now).announcements;
  assert.equal(entry.id,row.id);
  assert.equal(Date.parse(entry.publishedAt),row.publishedAt);
  assert.equal(entry.firstObservedAt,row.firstObservedAt??null);
  assert.equal(entry.knownAt,now);
  assert.equal(entry.bodyVerified,false);
  assert.equal(entry.sentimentStatus,'unassessed');
  assert.equal(entry.evidenceLevel,'headline-unverified');
 }
});
test('CNINFO rejects future or inconsistent clocks and competing identities before projecting headlines',t=>{
 const file=setup(t);
 for(const change of [{firstObservedAt:now+1},{firstObservedAt:now-2000},{symbol:'000001'},
    {codes:['000001']},{receivedAt:now-50,recordedAt:now-75},{sourceConflict:true}]){
  const report=fixture();Object.assign(report.sources[2].data.announcements[0],change);
  fs.writeFileSync(file,JSON.stringify(report));
  assert.equal(read(file,now).status,'invalid-or-stale');
 }
});
test('simulated source and row declarations cannot become original announcement observations',t=>{
 const file=setup(t),report=fixture();
 const origin=report.sources[2],row=origin.data.announcements[0];
 row.synthetic=true;
 fs.writeFileSync(file,JSON.stringify(report));
 assert.deepEqual(read(file,now).announcements,[]);
 delete row.synthetic;origin.data.simulated=true;
 fs.writeFileSync(file,JSON.stringify(report));
 assert.equal(read(file,now).status,'invalid-or-stale');
});

test('a raw CNINFO withdrawal survives the Python worker and the optional view',t=>{
 const report=fixture(), file=setup(t);
 const input={secCode:report.code,announcementId:'123',announcementTitle:'股份回购公告',
  announcementTime:now-1000,adjunctUrl:'finalpage/2026-11-06/123.PDF',withdrawn:true};
 const code='import sys,runpy,json\nn=runpy.run_path('+JSON.stringify(script)+')\nprint(json.dumps(n["announcements"]({"announcements":[json.load(sys.stdin)]},"600519",'+now+')))';
 const result=spawnSync(py,['-c',code],{input:JSON.stringify(input),encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);
 report.sources[2].data.announcements=JSON.parse(result.stdout);
 fs.writeFileSync(file,JSON.stringify(report));
 assert.equal(read(file,now).announcements.length,0);
 assert.equal(read(file,now).withdrawnAnnouncements.length,1);
 report.sources[2].data.announcements[0].id='999';
 fs.writeFileSync(file,JSON.stringify(report));
 assert.equal(read(file,now).status,'invalid-or-stale');
});

test('midnight catalogue dates stay searchable without certifying an intraday publication time',t=>{
 const file=setup(t), report=fixture(),row=report.sources[2].data.announcements[0];
 row.publishedAt=Date.parse('2026-11-06T00:00:00+08:00');
 fs.writeFileSync(file,JSON.stringify(report));
 const {announcements}=read(file,now);
 const linked=require('../src/strategy/issuer-event-linkage').linkIssuerEvents({symbol:report.code,announcements,now});
 assert.equal(linked.events.length,1);
 for(const entry of [announcements[0],linked.events[0]]){
  assert.equal(entry.publishedAt,null);assert.equal(entry.publicationDate,'2026-11-06');
  assert.equal(entry.knownAt,now);
 }
});

test('CNINFO worker preserves adverse declarations on the original directory response',t=>{
 const file=setup(t),report=fixture();
 const catalogue={synthetic:true,announcements:[{secCode:report.code,announcementId:'123',
  announcementTitle:'股份回购公告',announcementTime:now-1000,adjunctUrl:'finalpage/2026-11-06/123.PDF'}]};
 const program=[
  'import sys,runpy,json,io',
  'from unittest.mock import patch',
  'n=runpy.run_path('+JSON.stringify(script)+')',
  'raw=sys.stdin.buffer.read()',
  'with patch.dict(n["worker"].__globals__,{"permitted":lambda p:True}), patch("urllib.request.urlopen",return_value=io.BytesIO(raw)), patch("time.time",return_value='+now+'/1000):',
  ' print(json.dumps(n["worker"]("cninfo","600519","2026-11-01","2026-11-07")))',
 ].join('\n');
 const r=spawnSync(py,['-c',program],{input:JSON.stringify(catalogue),encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
 report.sources[2].data=JSON.parse(r.stdout);
 fs.writeFileSync(file,JSON.stringify(report));
 assert.equal(read(file,now).status,'invalid-or-stale');
 assert.deepEqual(read(file,now).announcements,[]);
});
