"""REPORT04. One owner read per viewport over the original 40-card inspector.
Run in an isolated loopback namespace from the Git root with Python Playwright
and Node 22. Set FIELD_OUT to a new private folder outside the repository.
No production data, external account, delivery, permission or weight changes.
Do not publish the field-level output. Keep only deidentified totals and code.
"""
from pair import *
from collections import Counter
import re

assert os.environ.get('FIELD_OUT') and not OUT.is_relative_to(ROOT.parent)
assert OUT.stat().st_mode & 0o077 == 0 and not list(OUT.iterdir())
source=(ROOT/'public/nova/card-audit.mjs').read_text()
marker='const fields=(check.fieldStates??[]).map('
assert source.count(marker)==1
line=source[:source.index(marker)].count('\n')
app='/nova/index.html?symbol=600884#/settings/diagnostics'
# Observe the actual immutable data at the display boundary. Never overwrite a
# getter, route, evaluator, response, clock or authority in the production app.
capture=r"""(()=>{
 const keys=['at','asOf','observedAt','receivedAt','generatedAt','retrievedAt','checkedAt','sourceAt','snapshotAt',
             'recordedAt','recorded','quoteAt','ts','date','day','tradeDate','snapshotDay','marketDate','priceAsOf'];
 const times=v=>Object.fromEntries(keys.flatMap(k=>['string','number'].includes(typeof v?.[k])?[[k,v[k]]]:[]));
 function entries(root,path){
  let rows=[{v:root,t:times(root)}];
  for(const part of path.split('.')){
   const list=part.endsWith('[]'),key=list?part.slice(0,-2):part;
   rows=rows.flatMap(({v,t,absent})=>{
    if(absent||v==null||typeof v!=='object'||!Object.hasOwn(v,key))return [{absent:absent||key,t}];
    if(list&&Array.isArray(v[key])){
     if(!v[key].length)return [{empty:key,t}];
     return v[key].map(x=>({v:x,t:{...t,...times(x)}}));
    }
    return [{v:v[key],t:{...t,...times(v[key])}}];
   });
  }
  return rows;
 }
 const sensitive=/(?:token|password|passcode|secret|authorization|sessionid|apiKey|phone|webhook|openid|deviceid|cookie|privateKey)/i;
 const hide=(k,v)=>sensitive.test(k)&&typeof v!=='boolean'?null:v;
 const fields=(check.fieldStates??[]).map(f=>{
  const val=table[f.route],origin=raw[f.route];
  const extract=x=>x==null?[]:entries(x,f.field).map(({v,t,...rest})=>{
   const secret=f.route.startsWith('/api/lock/')&&/(?:id|masked|boundPhone)$/i.test(f.field);
   return {v,private:secret,t,...rest};
  });
  return {route:f.route,field:f.field,state:f.state,values:extract(val),original:extract(origin)};
 });
 return JSON.stringify({cardId,fields,context:{now:context.now,day,date,role},routes},hide);
})()"""

dom=r"""els=>els.map(el=>{
 const fields=[],routes=[];
 el.open=true;
 for(const d of el.children){
  if(d.tagName!=='DETAILS')continue;
  const pane=d.querySelector(':scope>summary')?.textContent;
  if(!['数据来源与异常原因','逐项数据状态'].includes(pane))continue;
  d.open=true;
  for(const p of d.querySelectorAll(':scope>p')){
   const [path,label,...other]=p.textContent.split(' · ');
   if(!path.startsWith('/api/'))continue;
   if(!p.getClientRects().length)throw Error('unrendered details');
   if(pane==='数据来源与异常原因')routes.push([path,label,...other]);
   else{
    const state=p.dataset.fieldState;
    if(!state||!other.length||(state==='ok')!==(other[0]==='数据正常'))throw Error('invalid state');
    fields.push([path,label,state]);
   }
  }
 }
 return {cardId:el.dataset.cardAudit,heading:el.querySelector(':scope>summary').textContent,routes,fields};
})"""

registry=r"""async()=>{
 const {fieldDependencies}=await import('/nova/field-dependencies.mjs');
 const {permissionFor,retiredOwnerField}=await import('/nova/muse-wiring-permissions.mjs');
 return fieldDependencies().map(r=>({...r,
  retiredByField:retiredOwnerField(r.route,r.field),
  menuAllowed:['edit','view',''].map(role=>permissionFor(role,r.method,r.route).allow)}));
}"""

def digest(data):
 return hashlib.sha256(data if isinstance(data,bytes) else json.dumps(data,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()).hexdigest()

def unpack(obj,field):
 rows=[obj]
 for part in field.split('.'):
  many=part.endswith('[]')
  key=part[:-2] if many else part
  children=[]
  for row in rows:
   if type(row)!=dict or key not in row:continue
   x=row[key]
   if many and type(x)==list:children.extend(x)
   else:children.append(x)
  rows=children
 return rows

def checked(calls,observed):
 # For responses never write the raw envelope, request query, token or account.
 wire=[];roots={}
 for response,received in calls:
  u=urlsplit(response.url)
  assert response.request.method=='GET' and u.hostname=='127.0.0.1'
  try:raw=response.body()
  except Exception:continue
  try:d=json.loads(raw)
  except (ValueError,UnicodeDecodeError):d=None
  wire.append(dict(path=u.path,status=response.status,receivedAt=received,bytes=len(raw),sha256=digest(raw)))
  if d is not None:roots.setdefault(u.path,[]).append(d)
 result=Counter()
 for c in observed:
  for f in c['fields']:
   route,name=f['route'],f['field']
   rows=f['values']
   if f['state']!='ok':
    for r in [*rows,*f['original']]:
     if r.get('private') and r.get('v') is not None:r['v']='[private]'
    continue
   assert rows and all('v' in r and r['v'] is not None for r in rows),(route,name)
   private=any(r.get('private') for r in rows)
   direct=[r['v'] for r in rows]
   raw=roots.get(route,[])
   matched=any(unpack(x,name)==direct for x in raw)
   if matched:result['wire']+=1
   else:
    # The diagnostic card changes counter labels only, never add failures.
    assert route=='/api/diag' and name=='backoff',(route,name,len(raw))
    aliases={'beforeStartCount':'rejectedBeforeStart','afterStartCount':'rejectedAfterStart',
       'previousHttp':'lastFailureStatus','unsuccessfulTasks':'rejectedTasks'}
    def recover(x):
     if type(x)==dict:return {aliases.get(k,k):recover(v) for k,v in x.items()}
     return [recover(v) for v in x] if type(x)==list else x
    assert any(unpack(x,name)==recover(direct) for x in raw)
    result['renamed']+=1
   if private:
    for r in [*rows,*f['original']]:
     if r.get('v') is not None:r['v']='[private]'
   f['matchingWires']=[r['sha256'] for r in wire if r['path']==route]
   assert f['matchingWires'],(route,name)
 return wire,result

def inspect(p):
 width=p.viewport_size['width']
 p.goto(base+app,wait_until='domcontentloaded')
 button=p.get_by_role('button',name='查看 40 张卡片数据状态',exact=True)
 button.wait_for(timeout=32000)
 c=p.context.new_cdp_session(p)
 c.send('Debugger.enable')
 observed=[];errors=[];calls=[]
 def pause(evt):
  try:
   if evt.get('hitBreakpoints'):
    frame=evt['callFrames'][0]
    reply=c.send('Debugger.evaluateOnCallFrame',{'callFrameId':frame['callFrameId'],
        'expression':capture,'returnByValue':True,'silent':True})
    if reply.get('exceptionDetails'):errors.append(reply['exceptionDetails']['exception']['description'][:128])
    else:observed.append(json.loads(reply['result']['value']))
  finally:c.send('Debugger.resume')
 c.on('Debugger.paused',pause)
 out=c.send('Debugger.setBreakpointByUrl',dict(urlRegex=r'/nova/card-audit\.mjs(?:\?.*)?$',lineNumber=line))
 print('locations',width,len(out['locations']),line,flush=True)
 def collect(r):
  u=urlsplit(r.url)
  if u.path.startswith('/api/'):calls.append((r,int(time.time()*1000)))
 p.on('response',collect)
 click(p,button)
 p.wait_for_function("document.querySelectorAll('[data-card-audit]').length===40",timeout=210000)
 c.send('Debugger.removeBreakpoint',{'breakpointId':out['breakpointId']})
 c.detach();p.remove_listener('response',collect)
 print('capture',width,len(observed),len(calls),errors[:1],flush=True)
 assert not errors and len(observed)==40
 drawn=p.locator('[data-card-audit]').evaluate_all(dom)
 meta=p.evaluate(registry)
 wire,counts=checked(calls,observed)
 print('available',width,dict(counts),flush=True)
 data=dict(sha=sha,width=width,observed=observed,drawn=drawn,wire=wire,registry=meta)
 record('cards-'+str(width)+'.json',data)
 return data

gate=r"""
const fs=require('node:fs'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {createAuthoritativeDenominator}=require('./public/nova/muse-p3bc21-authority.mjs');
const {produceP3bc21Evidence}=require('./public/nova/muse-p3bc21-producer.mjs');
const {revision,ids,indicators,issuedAt,sourceRef}=JSON.parse(fs.readFileSync(0,'utf8'));
const original=createAuthoritativeDenominator({kind:'indicators',ids,revision,sourceRef,issuedAt});
const capturedAt=Date.now(),id='REPORT04';
const evaluate=(entries,extra={})=>{
 const result=produceP3bc21Evidence({revision,archive:[{id,revision,capturedAt,provenance:'authoritative-roster',
   data:{indicators:entries}}],options:{denominators:{indicators:original},...extra}});
 const row=result.items.find(r=>r.id===id);
 const artifact=result.artifactResolver(row.evidenceRef);
 if(artifact)assert.equal(createHash('sha256').update(artifact.content).digest('hex'),row.evidenceHash);
 return {ready:result.readyIds.includes(id),row,signoffAllowed:result.signoffAllowed};
};
assert.deepEqual(indicators.map(x=>x.id),ids);
const ok=evaluate(indicators);
assert.equal(ok.ready,true,JSON.stringify(ok));
assert.equal(ok.signoffAllowed,false);
const changed=patch=>[{...indicators[0],...patch},...indicators.slice(1)];
const bad=[evaluate(indicators.slice(1)),evaluate(changed({checked:false})),
 evaluate(changed({evidenceHash:null})),evaluate(indicators,{denominators:{}}),
 evaluate(indicators,{artifactResolver:()=>null})];
for(const r of bad)assert.equal(r.ready,false);
console.log(JSON.stringify({id,revision,ready:ok.ready,signoffAllowed:ok.signoffAllowed,
 authority:original.fingerprint,artifact:ok.row.evidenceHash,rejected:bad.length}));
"""

def ledger():
 import csv
 path='docs/validation/fayo-168-20261217/items.csv'
 data=(ROOT.parent/path).read_bytes()
 assert data==subprocess.check_output(['git','show',sha+':'+path],cwd=ROOT.parent)
 assert digest(data)=='bd68728d1c8e5417399e399955f858cfad07fa5e4f37f2b07c5bd954fc130472'
 issued=int(subprocess.check_output(['git','log','-1','--format=%ct',sha,'--',path],cwd=ROOT.parent))*1000
 rows={r['编号']:r['独立验收对象'] for r in csv.DictReader(data.decode('utf-8-sig').splitlines()) if r['编号'].startswith('FD')}
 assert list(rows)==[f'FD{i:03d}' for i in range(1,269)]
 return path,rows,issued

def writes():
 # UI13 contains exact route placements and the separate tests for each
 # original action. This is a read of existing receipts, not an invitation
 # to submit any request, especially on owner-only notification routes.
 root=ROOT.parent/'docs/validation/fayo-1151-browser/review-4d7a387a/ui13'
 hist=json.loads((root/'checks.json').read_bytes())
 assert hist['id']=='UI13' and len(hist['positions'])==27
 proofs={}
 for file,checksum in hist['evidence'].items():
  body=(ROOT.parent/file).read_bytes()
  assert digest(body)==checksum and json.loads(body)
  proofs[Path(file).stem.removeprefix('fayo-1149-')]=dict(file=file,sha256=checksum)
 assert len(proofs)==17
 entries={}
 for item in hist['positions']:
  receipt=[proofs[k.rsplit('/',1)[-1]] for k in hist['groups'][item['group']]]
  assert receipt
  for key,field in item['positions']:
   k=(key,item['card'])
   assert k not in entries
   entries[k]=dict(route=item['path'],field=field,group=item['group'],historic=receipt)
 assert len(entries)==118 and len({k for k,c in entries})==87
 return entries

def evaluate(data):
 path,original,issued=ledger()
 placements=writes()
 registry=data['registry']
 expected={};post={};proofs={k:[] for k in original}
 active=Counter()
 for row in registry:
  k=row['id'];cards=row['cards'];method=row['method'];route=row['route'];field=row['field']
  assert original[k]=='、'.join(cards)+' '+method+' '+route+' '+field,(k,original[k],cards,method,route,field)
  assert row['unit'] and row['meaning'] and row['timing']
  assert row['retired']==row['retiredByField'] and not any(row['menuAllowed'][1:])
  active[method]+=len(cards)
  for card in cards:
   if method=='GET':
    ref=(card,route,field);assert ref not in expected
    expected[ref]=row
   else:
    assert method=='POST'
    old=placements[k,card]
    assert old['route']==route and old['field']==field
    if row['retired']:assert not any(row['menuAllowed'])
    post[k,card]=old
    proofs[k].append(dict(card=card,mapping=old,menuAllowed=row['menuAllowed'],retired=row['retired']))
 assert list(proofs)==[x['id'] for x in registry]
 assert active=={'GET':297,'POST':118} and post==placements
 seen=set();routes=set();states=Counter()
 assert len(data['drawn'])==len(data['observed'])==40
 assert data['sha']==sha
 for i,(drawn,receipt) in enumerate(zip(data['drawn'],data['observed']),1):
  card=drawn['cardId']
  assert card==f'C{i:02d}'==receipt['cardId']
  assert receipt['context']['role']=='edit' and receipt['context']['now']>0
  assert drawn['fields']==[[f['route'],f['field'],f['state']] for f in receipt['fields']]
  reasons={r['path']:r['reason'] for r in receipt['routes']}
  assert set(reasons)=={r[0] for r in drawn['routes']}
  routes.update(reasons)
  count=Counter(row[2] for row in drawn['fields'])
  available=len(drawn['fields'])-count['retired']
  if available:assert f"数据正常 {count['ok']}/{available} 项" in drawn['heading']
  if count['retired']:assert '不计通过' in drawn['heading']
  states.update(count)
  for f in receipt['fields']:
   pos=(card,f['route'],f['field']);row=expected[pos]
   assert pos not in seen and row['retired']==(f['state']=='retired')
   seen.add(pos)
   reads=[v for v in data['wire'] if v['path']==f['route']]
   assert reasons[f['route']] and (reads or f['state']!='ok')
   proofs[row['id']].append(dict(card=card,projection=f,receipt=receipt['context'],reason=reasons[f['route']],reads=reads))
 assert seen==set(expected) and len(routes)==105
 indicators=[]
 for row in registry:
  k=row['id']
  assert len(proofs[k])==len(row['cards'])
  indicators.append(dict(id=k,checked=True,evidenceHash=digest([sha,row,proofs[k]])))
 result=subprocess.run(['node','-e',gate],cwd=ROOT,
  input=json.dumps(dict(revision=sha,ids=list(original),indicators=indicators,sourceRef=path+'#FD',issuedAt=issued)),
  text=True,check=True,stdout=subprocess.PIPE)
 check=json.loads(result.stdout)
 print('authority',data['width'],sum(states.values()),dict(states),len(post),check,flush=True)
 return dict(check=check,width=data['width'],states=dict(states),readPositions=len(seen),writePositions=len(post),
             indicators=indicators,wireCount=len(data['wire']))

if __name__=='__main__':
 summary=[]
 with pair() as (pc,phone,w,restart,retired):
  for page in (pc,phone):
   data=inspect(page)
   # The evidence is the exact retained run, never replenished from a peer.
   raw=(OUT/('cards-'+str(data['width'])+'.json')).read_bytes()
   item=evaluate(json.loads(raw))
   item['sha256']=digest(raw);summary.append(item)
   page.goto(base+'/manifest.json')
 assert {v['width'] for v in summary}=={390,1440}
 record('report04.json',dict(revision=sha,scope='isolated action boundaries, explicit unavailable states, no commercial feed or live market certification',checks=summary))
