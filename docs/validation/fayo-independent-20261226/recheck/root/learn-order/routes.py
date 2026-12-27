"""Native learnall cold-cache path in a disposable, loopback-only original server. No outside requests."""
from pathlib import Path
import hashlib, json, os, socket, sys, subprocess, time, copy

import verify_brief58 as wrapper
from owner import login
assert __debug__ and {n for _,n in socket.if_nameindex()}=={'lo'}
assert 'V6_KLINE_CACHE_DIR' not in os.environ
S=Path(wrapper.__file__).resolve().parents[1]
h=lambda b:hashlib.sha256(b).hexdigest()
sha=lambda p:h(p.read_bytes())
p=Path(sys.argv[2]).resolve()
inp=p/'private.json'; base=json.loads((p/'input-result.json').read_bytes())
assert sha(inp)==base['privateInputSHA256']
source=json.loads(inp.read_bytes())
pin=subprocess.check_output(['git','rev-parse','HEAD'],cwd=S,text=True).strip()
assert pin=='649386b78cd12f41f0698da6368d01a2973d6f23'
keys=sorted(k for k,v in source.items() if v['rows'][65]['pct']>=3 and v['rows'][66]['pct']<3)
assert keys[0]=='000002' and len(keys)>=12
kinds=['gap','duplicate','reordered','missing-day','wrong-market-day','no-price','bad-volume','bad-date','missing-tail-day','zero-change','growing','whole']
mapping=dict(zip(kinds,keys[:len(kinds)],strict=True))
def dataset(edit):
 data={k:{**copy.deepcopy(source[k]),'code':k} for k in mapping.values()}
 if edit:
  for kind,code in mapping.items():
   rows=data[code]['rows']
   assert [r['date'] for r in rows[64:67]]==['2026-11-30','2026-12-01','2026-12-02']
   if kind=='gap':del rows[65]
   if kind=='duplicate':rows.insert(66,dict(rows[65]))
   if kind=='reordered':rows[65],rows[66]=rows[66],rows[65]
   if kind=='missing-day':del rows[65]['date']
   if kind=='wrong-market-day':rows[65]['date']='2026-11-29'
   if kind=='no-price':rows[65]['close']=None
   if kind=='bad-volume':rows[65]['volume']=-1
   if kind=='bad-date':rows[65]['date']='2026-11-31'
   if kind=='missing-tail-day':del rows[-1]['date']
   if kind=='zero-change':rows[65]['pct']=0
   if kind=='growing':del rows[66:]
 return data
def prepare(launch):
 def start(*args,**kwargs):
  kwargs['measure_wash']=False
  return launch(*args,**kwargs)
 return start
def normalized(x):
 if isinstance(x,dict):return {k:normalized(v) for k,v in x.items() if k not in ('updatedAt','minedAt')}
 if isinstance(x,list):return [normalized(y) for y in x]
 return x
def digest(x):
 return h(json.dumps(normalized(x),sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode())
assert sys.argv[3] in ('controls','clean')
def verify(browser,baseurl,password,root):
 assert baseurl.startswith('http://127.0.0.1:') and root.resolve()!=S
 tracked=['analysis.js','server.js','learnall.js']
 sources={n:sha(S/n) for n in tracked}
 assert {n:sha(root/n) for n in tracked}==sources
 cache=root/'.kline_cache';cache.mkdir(exist_ok=True)
 db=root/'learnall.json'
 assert not list(cache.glob('*.json')) and not db.exists()
 t=login(browser,baseurl,password)
 ctx=browser.new_page();headers={'Origin':baseurl,'X-QD-Token':t,'Authorization':'Bearer '+t}
 def get():
  res=ctx.request.get(baseurl+'/api/learnall-status',headers=headers)
  assert res.status==200
  b=res.json();assert b.get('ok') is True
  return {k:b.get(k) for k in ['n','hits','hitsZt','ver','codes','days','lastDay']}
 assert get()['n']==0
 def receipts():
  res=ctx.request.get(baseurl+'/api/push-log?n=100',headers=headers)
  assert res.status==200
  x=res.json();assert x['ok'] and x['sentToday']==0
  return [r for r in x['log'] if '全A股学习入库' in r.get('status','')]
 assert len(receipts())==0
 def run(rows):
  prior=len(receipts())
  for key,v in rows.items():
   f=cache/(key+'.json');assert not f.is_symlink()
   f.write_text(json.dumps(v,ensure_ascii=False,separators=(',',':')))
  res=ctx.request.post(baseurl+'/api/learnall-ingest',data={},headers=headers)
  assert res.status==200 and res.json()['pending'] is True
  # A subsequent GET executes after the small synchronous ingestion and its immediate completion callbacks.
  seen=get()
  for _ in range(20):
   if db.exists() and seen.get('codes') and len(receipts())==prior+1:break
   time.sleep(.05);seen=get()
  assert db.exists()
  raw=json.loads(db.read_bytes())
  assert [seen['n'],seen['hits'],seen['hitsZt'],seen['codes']]==[raw['n'],raw['hits'],raw['hitsZt'],len(raw['prog'])]
  summary={'post':res.status,'status':seen,'daySum':sum(raw['days'].values()),'rawFingerprint':sha(db),
    'samplesOnDec1':raw['days'].get('2026-12-01',0),'wrongCalendarKeys':sorted(k for k in raw['days'] if k not in calendar),
    'progress':{name:raw['prog'].get(code) for name,code in mapping.items()}}
  logs=receipts();assert len(logs)==prior+1
  x=logs[0].get('excluded',None)
  assert x is None or (type(x)==dict and all(k.isalpha() and type(v)==int and v>=0 for k,v in x.items()))
  summary['excluded']=x
  summary['fingerprints']={k:digest(raw[k]) for k in ['stat','days','prog','buckets','rules']}
  summary['canonical']=digest({k:v for k,v in raw.items() if k!='updatedAt'})
  summary['cells']=len(raw['stat'])
  summary['rules']={t:{l:len((v or {}).get(l,[])) for l in ('single','pair')} for t,v in raw['rules'].items()}
  return summary,raw
 calendar={r['date'] for r in source[keys[0]]['rows']}
 bad=dataset(sys.argv[3]=="controls");clean=dataset(False)
 first,r=run(bad);second,u=run(clean);repeated,v=run(clean)
 assert repeated==second and u==v
 assert {n:sha(root/n) for n in tracked}==sources
 ctx.close()
 n=sum(len(x['rows'])-2 for x in clean.values());hits=sum(r['pct']>=3 for x in clean.values() for r in x['rows'][2:])
 return dict(pin=pin,scope='Mutations of real late-history series selected for a discriminating Dec 1 label. Not live trading, not production, not performance sampling.',sources=sources,sourcePayload=sha(inp),
    mode=sys.argv[3],tickerByCase=mapping,initial=first,completeInput=second,replayIdentical=True,completeReference=dict(n=n,hits=hits,codes=len(clean),days=82),
    outboundCalls=0,realMessages=0,allRequestsOnLoopback=True)
wrapper.main(verify,prepare)
