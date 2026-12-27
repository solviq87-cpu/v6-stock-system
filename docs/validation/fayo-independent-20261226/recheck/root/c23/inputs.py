"""Late historical aggregate audit only. INPUT contains exact venue.json and memo.json from the prior private run."""
from pathlib import Path
from collections import Counter
from decimal import Decimal
from datetime import datetime
import csv,json,hashlib,sys,re,os
os.umask(0o077)
proof,work,market,dest=map(Path,sys.argv[1:5])
def load(f):return json.loads(f.read_bytes())
def sha(f):return hashlib.sha256(f.read_bytes()).hexdigest()
xref=load(proof/'cross-venue.json')
memo=load(proof/'memo.json')
assert sha(work/'venue.json')==xref['cacheSha256']
assert sha(work/'memo.json')==memo['events']
v=load(work/'venue.json')
act=load(work/'memo.json')['events']
days=v['days']
assert len(days)==84 and set(days)==set(act)
assert days[0]=='2026-08-24' and days[-1]=='2026-12-25'
universe={s for s,(a,b) in v['master'].items() if s.startswith('00') and any(s in v['quotes'][t] for t in days)}
amount={}
dates=[]
for r in xref['receipts']:
    if not r['file'].startswith('quotes'):continue
    source=market/'raw'/r['file']
    path=market/'local'/(source.stem+'.csv')
    assert sha(path)==r['csvSha256'] and sha(source)==r['sha256']
    dates.append(datetime.fromisoformat(r['received']))
    with path.open(encoding='utf-8-sig',newline='') as f:
        for index,line in enumerate(csv.DictReader(f),1):
            s=line['证券代码']
            if s not in universe:continue
            day=line['交易日期']
            a=line['成交金额(万元)'].strip().replace(',','')
            amt=Decimal(a)*10000 if a not in ('','-','--') else None
            assert amt is None or amt==int(amt)
            assert (day,s) not in amount
            amount[day,s]=int(amt) if amt is not None else None
        assert index==r['matchedRows']
assert len(dates)==18
reject=Counter()
def one(s):
    if v['master'][s][0]>'2026-08-01':return 'recent-listing'
    rows=[v['quotes'][d].get(s) for d in days]
    if None in rows:return 'not-all-days'
    if any(re.search('ST|退|^N|^C',q[0]) for q in rows):return 'special'
    if len(set(q[0] for q in rows))>1:return 'renamed'
    if any(s in act[d] for d in days):return 'corporate-action'
    if any(any(y is None for y in q[1:]) or min(*q[1:6],q[7])<=0 or not amount[d,s] for d,q in zip(days,rows)):return 'incomplete'
    if any(q[1]!=rows[i-1][5] for i,q in enumerate(rows) if i):return 'reference-break'
    if any(not (q[4]<=min(q[2],q[5])<=max(q[2],q[5])<=q[3] and (q[1]*90+50)//100<=q[4] and q[3]<=(q[1]*110+50)//100) for q in rows):return 'bar-or-limit'
    return rows
cases={}; n=Counter()
for s in sorted(universe):
    q=one(s)
    if isinstance(q,str):
        reject[q]+=1
        continue
    r=[]
    for i,(day,(name,prev,op,hi,lo,close,change,vol)) in enumerate(zip(days,q,strict=True)):
        assert vol%100==0
        # SZSE daily report is in 10,000 shares and CNY 10,000. Use lots and reported CNY.
        r.append(dict(date=day,open=op/100,high=hi/100,low=lo/100,close=close/100,pct=change/100,
                      volume=vol//100,amount=amount[day,s]))
        if i<2:continue  # learnall consumes indices 1..n-2 as observations
        n['samples']+=1
        n['upByPublishedPct']+=change>=300
        n['upByCloseCents']+=close*100>=prev*103
        n['upDisagreement']+=(change>=300)!=(close*100>=prev*103)
        n['nearIntradayOrClose']+=change>=950 or hi*200>=prev*219
        n['nearHighOnly']+=change<950 and hi*200>=prev*219
        n['nearExactBoundary']+=hi*200==prev*219
        n['sealedAtLimit']+=close==(prev*110+50)//100
    cases[s]=dict(name=q[0][0],limitPct=10,rows=r)
assert len(cases)+sum(reject.values())==len(universe)
assert n['samples']==len(cases)*82
data=dest/'private.json'
with data.open('x') as f:json.dump(cases,f,ensure_ascii=False,separators=(',',':'))
summary=dict(venue=xref['cacheSha256'],memo=memo['events'],files=len(dates),firstReceipt=min(dates).isoformat(),
    lastReceipt=max(dates).isoformat(),calendar=[days[0],days[-1]],signals=[days[1],days[-2]],targets=[days[2],days[-1]],
    initial=len(universe),firstExclusion=reject,kept=len(cases),targetsFromOriginalDailyNumbers=n,
    privateInputSHA256=sha(data),scope='Late-history SZSE 00-prefix complete series only. Selection uses all 84 days for data verification, never a decision universe. No portfolio or probability calibration.')
print(json.dumps(summary,ensure_ascii=False,indent=2))
