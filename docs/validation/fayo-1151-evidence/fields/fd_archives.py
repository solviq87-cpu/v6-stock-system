"""Original POST field replay audit. Run from repository root after pool_projection.py. No network."""
from pathlib import Path
import datetime,hashlib,json,re,subprocess
D=Path('docs/validation')
out=Path(__file__).parent/'evidence'
read=lambda f:json.loads(f.read_bytes())
digest=lambda f:hashlib.sha256(f.read_bytes()).hexdigest()
tz=datetime.timezone(datetime.timedelta(hours=8))
def bt(t):return datetime.datetime.fromtimestamp(t/1000,tz).isoformat(timespec='milliseconds')
def original(p):
 assert subprocess.check_output(['git','show','2f7ec6c5d00819ec28f6a895757c180823f3266a:'+str(p)])==p.read_bytes(),p
 return digest(p)
def wb123():
 d=read(D/'fayo-wb123-per-item-acceptance-20261225.json')
 def lookup(x):
  if type(x)==dict:
   if x.get('id') in ('FD187','FD205'):yield x
   else:
    for v in x.values():yield from lookup(v)
  if type(x)==list:
   for v in x:yield from lookup(v)
 return {x['id']:x for x in lookup(d)}
ledger=wb123()
assert set(ledger)=={'FD187','FD205'}
replay=read(out/'pool-projection.json')
acts=read(D/'fayo-1149-pool-actions.json')
assert acts['viewDenied']==['GET','POST'] and acts['editorRecomputeDisabled'] and acts['pushAllCalls']==0
result={'sourceCommit':'2f7ec6c5d00819ec28f6a895757c180823f3266a','replayBase':replay['sha'],'scope':'Archived natural-time owner recomputations on same-session local snapshots and independent current UI projection. No new upstream calls. Not a check of quote freshness, weights, actual trade or complete-market coverage.','items':{}}
for k,f in [('FD187','quant184'),('FD205','pool183')]:
 ref=D/('fayo-1149-'+f+'.json')
 script=Path('V6_BO/scripts')/('verify_'+f+'.py')
 src={str(p):original(p) for p in [ref,script]}
 w=ledger[k];assert w['acceptanceObject'].endswith(' items[]') and w['developmentLedger']['proof']==ref.name
 assert [x['sha256'] for x in w['evidence'] if x['path']==str(ref)]==[digest(ref)]
 d=read(ref)
 xs=d['rows'][0]['items'] if k=='FD187' else d['checked']
 codes=[x['code'] for x in xs]
 assert all(re.fullmatch(r'\d{6}',c) for c in codes) and len(set(codes))==len(codes)==(50 if k=='FD187' else 16)
 posts=[x for x in d['rows'] if x['method']=='POST']
 assert [(x['width'],x['role']) for x in posts]==[(1440,'edit'),(390,'edit')]
 assert not any(x['role']=='view' and x['method']!='GET' for x in d['rows'])
 assert len({x['data']['stockSnapshotVersion'] for x in d['rows']})==len({x['data']['stockSnapshotAt'] for x in d['rows']})==1
 assert all(len(x['data']['stockSnapshotVersion'])==64 and x['data']['snapshotDay']=='20261221' and x['instant']==0 for x in d['rows'])
 current=[x for x in replay['cases'] if x['id']==k]
 assert len(current)==2 and all(x['sha256']==digest(ref) and x['sameOrderedCodes'] and x['displayedCards']==len(xs) and x['retiredRealStatus']==403 for x in current)
 p=posts[0]['data']
 assert all(0<x['price'] and x['quoteAt']<=p['stockSnapshotAt'] and bt(x['quoteAt']).startswith('2026-12-21T') for x in xs)
 seen=[]
 for x in posts:
  b=x['data'];text=x['text']
  assert b['stockSnapshotAt']<=b['asOf']<=x['at'] and '2026-12-21T09:30'<=bt(x['at'])<'2026-12-21T11:30'
  assert b['totalScanned']==p['totalScanned'] and p['count']==b['count'] and not b['marketFrozen'] and not b['snapshotRetained'] and not b['freezeUnavailable']
  assert text.startswith('主动重算') and str(len(xs))+' 行' in text and str(p['count'])+' 只' in text and b['note'] in text
  seen.append({'width':x['width'],'method':x['method'],'serverAt':bt(b['asOf']),'browserAt':bt(x['at']),'itemCount':len(xs),'reported':b['count'],'instantQuotes':x['instant']})
 item=dict(contract=w['acceptanceObject'],evidence=src,snapshotVersion=p['stockSnapshotVersion'],snapshotAt=bt(p['stockSnapshotAt']),testedCount=p['totalScanned'],originalRecomputations=seen,currentReplay='pool-projection.json',historicalSourceIdsOnly=True,oldReaderPostDenied=True)
 if k=='FD187':
  assert 'if rows:assert items==rows[0]' in script.read_text()
  assert p['scanCoverage']['receivedRows']==5582 and p['scanCoverage']['evaluated']==2877 and p['count']==373
  assert all(x['historyReceivedAt']<=x['quoteAt'] and x['historyThrough']<=bt(x['quoteAt'])[:10] for x in xs)
  assert all(x['hit'] and x['hitIds']==[h['id'] for h in x['hit']] and all(h['text'] for h in x['hit']) for x in xs)
  prior=[x for x in xs if x['historyScope']=='previous-settled-session']
  assert len(prior)==28 and all(x['historyThrough']=='2026-12-18' and not {1,3,4}.intersection(x['hitIds']) for x in prior)
  other=read(D/'fayo-1149-quant-post-20261223.json')
  assert len(other['batches'])==3 and all(t['width']==390 and t['rows']==50 and t['at']<=t['observedAt'] for t in other['batches'])
  item.update(priorHistories=len(prior),currentHistories=len(xs)-len(prior),input=d['inputHash'],matchingHitLists=len(xs),extraDec23MobileOnlyRows=150,completeForScope=p['completeForScope'])
 else:
  assert 'if check is not None:assert checks==check' in script.read_text()
  assert read(D/'fayo-1149-signoff-23.json')['evidenceSHA256'][ref.name]==digest(ref)
  assert all(x['codes']==codes for x in d['rows'])
  ev=p['auctionEvidence']
  assert bt(ev['capturedAt']).startswith('2026-12-21T09:28:54') and bt(ev['publishedAt']).startswith('2026-12-21T09:30:48')
  assert not ev['verifiedLive'] and not ev['executedAmountCertified']
  assert all(x['opening']['code']==x['code'] and x['opening']['quoteAt']<=x['opening']['receivedAt']<=ev['capturedAt']<ev['publishedAt']<x['quoteAt'] for x in xs)
  assert all((format(x['opening']['price'],'.2f')+' 元') in x['text'] and '非即时确认' in x['text'] and x['opening']['source'] in x['text'] and x['reasons'] for x in xs)
  assert p['totalScanned']==4605 and p['count']==16
  item.update(input=d['inputHashes'],capturedAt=bt(ev['capturedAt']),publishedAt=bt(ev['publishedAt']),openingVsLaterAligned=len(xs),executedAmountCertified=False,verifiedLive=False)
 result['items'][k]=item
(out/'fd187-205-archive.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
