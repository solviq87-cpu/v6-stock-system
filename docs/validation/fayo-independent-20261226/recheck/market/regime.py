"""84 SZSE A historical snapshots. Original importer and owner-only loopback read. No independent market score supplied."""
import subprocess,sys,time,statistics,copy
from panel import *
from owner import native,sha
def run(repo,local,raw,out):
 native_code=Path(__file__).with_suffix('.cjs')
 dated=[];wide=[];miss=[];precision=[];sums=Counter()
 with subprocess.Popen(['node',native_code,repo],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as p:
  def analyze(snap):
   text=json.dumps(snap,separators=(',',':'))
   p.stdin.write(text+'\n');p.stdin.flush()
   ans=json.loads(p.stdout.readline())
   assert ans['sha']==sha(text.encode())
   return text,ans
  for t,book,f in iter_days(local,origins=True):
   stocks=[];outside=[];returns=[];amount=0;idle=[]
   for c,r in sorted(book.items()):
    if not a(c):continue
    prev,op,h,l,z,pct,vol,m=prices(r)
    assert m*10000==int(m*10000)
    item=dict(code=c,tradeDate=t,pctChange=float(pct),amount=int(m*10000),suspended=vol==0)
    stocks.append(item)
    if vol>0 and (z!=prev and pct==0):
     precision.append(dict(day=t,symbol=c,name=r['证券简称'],reference=str(prev),close=str(z),pctReceived=str(pct),fromPricesPct=round6((z/prev-1)*100),origin=f+'#'+r['line']))
    if vol==0:idle.append(c)
    elif abs(pct)>100:
     outside.append(c);miss.append(dict(day=t,symbol=c,name=r['证券简称'],pct=float(pct),origin=f+'#'+r['line']))
    else:
     returns.append(pct);amount+=item['amount']
   snap=dict(date=t,source='SZSE-ShowReport-historical-A',historicalOnly=True,retrievedAt=meta(raw,f)['knownAt'],universeSize=len(stocks),stocks=stocks)
   text,ans=analyze(snap)
   answ=ans['result'];b=answ['breadth'];dist=b['distribution']
   assert b['date']==t and b['observed']==len(returns) and b['invalid']==len(idle)+len(outside)
   assert b['universeSize']==len(stocks)
   assert b['up']==sum(r>0 for r in returns) and b['down']==sum(r<0 for r in returns) and b['flat']==sum(r==0 for r in returns)
   assert abs(b['observedAmount']-amount)<.00001 and b['amountObserved']==b['observed']
   assert b['limitUp'] is None and b['limitDown'] is None
   assert not b['qualifiedObserved'] and not answ['usable'] and answ['historicalOnly'] and b['decisionBreadthScore'] is None
   assert set(i['code'] for i in b.get('outsideRange',[]))==set(outside)
   assert abs(float(statistics.median(returns))-dist['medianPct'])<1e-10
   assert abs(float(sum(returns)/len(returns))-dist['meanPct'])<1e-10
   counts=dict(total=len(stocks),observed=len(returns),suspended=len(idle),excludedOutside=len(outside),up=b['up'],down=b['down'],flat=b['flat'],decisionQualified=b['qualifiedObserved'])
   sums.update(counts)
   dated.append(dict(day=t,**counts,observedCny=amount,medianPct=round6(dist['medianPct']),meanPct=round6(dist['meanPct']),coverage=b['coverage'],knownAt=snap['retrievedAt'],bytes=len(text),sha=ans['sha']))
   if t=='2026-12-25':last=snap;target=answ
  negative={}
  for case in ['exact-dup','conflicting-dup','missing-date','after-asof']:
   edit=copy.deepcopy(last)
   if case.endswith('dup'):
    row=copy.deepcopy(edit['stocks'][0]);edit['stocks'].append(row)
    if case=='conflicting-dup':row['pctChange']+=1
   elif case=='missing-date':edit.pop('date')
   else:edit['date']='2026-12-28'
   text=json.dumps(edit,separators=(',',':'))
   if case.endswith('dup'):
    _,ans=analyze(edit)
    b=ans['result']['breadth']
    assert b['observed']==target['breadth']['observed']-(case=='conflicting-dup')
    negative[case]={k:b[k] for k in ('observed','invalid','decisionUsable')}
   else:negative[case]=edit
  p.stdin.close()
  assert p.wait(timeout=10)==0
 assert len(dated)==84
 path='/api/research/observed-regime'
 posts=[]
 with native(Path(repo).resolve()/'V6_BO') as (_,base,env,get,newpage):
  for label,s in [('original',last),('missing-date',negative.pop('missing-date')),('after-asof',negative.pop('after-asof'))]:
   meta_,r=get(path,payload=dict(snapshot=s))
   assert meta_['code']==200 and r['ok'] and not r['verifiedLive']
   answer=r['analysis'];b=answer['breadth']
   if label=='original':assert answer==target
   else:assert not b['usable'] and not answer['usable']
   posts.append(dict(variant=label,**meta_,bodyOk=r['ok'],verifiedLive=r['verifiedLive'],usable=answer['usable'],breadthUsable=b['usable'],reason=b.get('reason',answer['reason']),observed=b.get('observed')))
 write_csv(out,'regime-daily.csv',dated)
 write_json(out,'regime.json',dict(route=path,sources=ans['sources'],nodeVersion=subprocess.check_output(['node','-v'],text=True).strip(),sessions=len(dated),all=sums,outside=miss,reportedFlatBelowReference=precision,last=target,negative=negative,loopback=posts,scope='SZSE A only. Venue final pct and amount in CNY, zero-volume halts confirmed independently. No raw limit flags, no score, no retroactive decision, no network beyond loopback. Historical mode tests only.'))
if __name__=='__main__':run(*sys.argv[1:])
