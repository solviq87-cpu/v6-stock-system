"""Original retained ratios, evidence clocks and independent conditional bounds. Read-only, no network."""
from pathlib import Path
import sys,hashlib,json,csv,collections,gzip,re
from decimal import Decimal as D,ROUND_HALF_UP,ROUND_CEILING
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from exchange import roster
repo,raw,local=map(Path,sys.argv[1:4]);hashes={};b='docs/validation/'
def sha(x):return hashlib.sha256(x).hexdigest()
def checked(p):
 s=(repo/p).read_bytes();hashes[p]=sha(s);return s
def get(name):return json.loads(checked(b+'fayo-1149-'+name+'.json'))
def rounded(x,places='.01'):return x.quantize(D(places),rounding=ROUND_HALF_UP)
def num(v):return D(str(v).replace(',',''))
def verified(name):
 f=raw/(name+'.xlsx');m=json.loads((raw/(f.name+'.meta')).read_bytes())
 assert sha(f.read_bytes())==m['sha256']
 with (local/(name+'.csv')).open() as s:r=list(csv.DictReader(s))
 return r,dict(file=f.name,sha256=m['sha256'],received=m['knownAt'])
d=b+'fayo-data-capability-20261211/real-intake-20261212/sources/szse-xlsx'
oldmeta=json.loads(checked(d+'.meta.json'))
assert sha(gzip.decompress(checked(d+'.raw.gz')))==oldmeta['sha256']
old=roster(repo/(d+'.raw.gz'))
end,receipt=verified('szroster');new={r['A股代码']:r for r in end}
prices,pReceipt=verified('quotes2026-12-212026-12-25')
endShares={v['证券代码']:(int(num(v['成交量(万股)'])*10000),int(v['line'])) for v in prices if v['交易日期']=='2026-12-23'}
t=get('turnover222');p=get('pm-20261223')
assert t['day']=='2026-12-23' and t['historicalOnly'] and not t['decisionUsable'] and not t['verifiedLive']
assert len(t['samples'])==len(p['scans'])==7
source=checked('V6_BO/scripts/verify-exchange-turnover.py').decode()
assert "Decimal('4.5')<x<10,5<x<=10" in source
cases=collections.defaultdict(list);direction=[collections.Counter(),collections.Counter()];scores=collections.Counter()
def inrange(x):return [D('4.5')<x<10,5<x<=10]
for v,ref in zip(t['samples'],p['scans']):
 assert v['at']==ref['stockSnapshotAt'] and v['sha256']==ref['snapshotFileSHA256']
 assert v['rows']==v['unavailable']+sum(a['consistent']+a['different'] for a in v['stats'].values())
 scores.update({k:v[k] for k in ['rows','unavailable']})
 for venue,s in v['stats'].items():
  assert s['smallBoundary']==[]
  scores.update({k:s[k] for k in ['consistent','different','within005']})
  for code,original,alternate in s['boundary']:
   assert venue=='szse'
   pair=list(zip(inrange(num(original)),inrange(num(alternate))))
   assert any(x!=y for x,y in pair)
   for j,(x,y) in enumerate(pair):
    if x!=y:direction[j]['inToOut' if x else 'outToIn']+=1
   cases[code].append((v['at'],num(original),num(alternate)))
controls={}
for code,x in sorted(cases.items()):
 q=[int(num(directory[code]['A股流通股本'])) for directory in [old,new]]
 assert q[0]>0 and q[1]>0
 vol,line=endShares[code]
 record=dict(ticker=code,pairs=len(x),rows12and25=[old[code]['line'],new[code]['line']],shares12and25=q,volume23=vol,volumeSourceLine=line,intervals=[dict(snapshotAt=m,original=str(r),computed=str(f)) for m,r,f in x])
 if q[0]==q[1]:
  # 0.01 万股 display resolution. Allow a full 100 shares extra, not less than actual named display precision.
  limit=D(vol+100)*100/q[0]
  beyond=[m for m,r,f in x if r-D('.005')>limit]
  record.update(conditionalUpperPct=str(limit.quantize(D('.000001'),rounding=ROUND_CEILING)),reportedAboveUpper=beyond,recomputedAboveUpper=[m for m,r,f in x if f-D('.005')>limit])
 controls[code]=record
assert scores['consistent']==20722 and scores['different']==2119 and scores['within005']==1408
assert sum(map(len,cases.values()))==40 and len(cases)==13 and [sum(k.values()) for k in direction]==[32,27]
# Historical BSE original fields available for 10 discrepant names. Inspect these only.
bse=get('bse-turnover');roll=get('turnover-rollover')
assert bse['roster']==roll['roster'] and bse['independent']['batchSha256']==roll['batchSha256']
assert len(bse['bse']['pages'])==18 and len({q['sourceHash'] for q in bse['bse']['pages']})==18
for r in bse['independent']['differences']:
 assert rounded(D(r['lots'])*10000/r['floatShares'])==num(r['calculated'])!=num(r['reported'])
delay=bse['bse']['availableAt']-max(bse['independent']['quoteAtRange']);assert delay>0
# Shanghai volumes. Independent decimal calculation of the displayed five-day ratio, then a conditional rounding-band intersection.
screen=get('closing-window')['updated'];replayed=[]
for x in screen['volumeViews']:
 c=x['code'];wide=x['width'];rows=x['baseline']
 switch=next(k for k in screen['switchObservations'] if k['code']==c and k['width']==wide)
 assert switch['clocks'][:2]==[x['quoteAt'],x['quoteReceivedAt']] and x['historyAt']<=x['quoteAt']<=x['quoteReceivedAt']<=x['checkedAt']
 assert len(rows)==5 and [item['date'][-2:] for item in rows]==['15','16','17','18','21']
 scale=D('.0005' if 'ths 截至' in x['screen'] else '.005')
 lo=max(num(v['volumeShares'])*100/(num(v['turnover'])+scale) for v in rows)
 hi=min(num(v['volumeShares'])*100/(num(v['turnover'])-scale) for v in rows)
 vr=num(x['shares'])*5*14400/(x['elapsedSeconds']*sum(num(v['volumeShares']) for v in rows))
 tr=num(x['turnover'])*5/sum(num(v['turnover']) for v in rows)
 assert '盘中量比 '+str(rounded(vr,'.000001'))+' 倍' in x['screen'] and '换手率倍数 '+str(rounded(tr,'.000001'))+' 倍' in x['screen']
 values=[num(x['shares'])*100/q for q in [hi,lo]]
 assert hi>=lo and all(rounded(v)==num(x['turnover']) for v in values)
 replayed.append(dict(code=c,width=wide,historyAt=x['historyAt'],source=x['source'],quoteAt=x['quoteAt'],receivedAt=x['quoteReceivedAt'],observedAt=x['checkedAt'],shares=x['shares'],reportedPct=x['turnover'],priorAssumedHalfStep=str(scale),commonFloatConditional=[int(lo)+1,int(hi)],impliedPctConditional=[str(rounded(v,'.000001')) for v in values],volumeMultiple=str(rounded(vr,'.000001')),turnoverMultiple=str(rounded(tr,'.000001'))))
summary=dict(ids='MD23 REPORT02',candidate='522f98cebfd7adff52c422fb73255dfe01823e55',hashes=hashes,sourceReceipts=[receipt,pReceipt],historicRosterFetchedAt=oldmeta['observedAt'],original23=dict(versions=len(t['samples']),totals=scores,boundaryShares=len(cases),boundaryStockVersions=sum(map(len,cases.values())),crossing45exclusiveTo10exclusive=direction[0],crossing5exclusiveTo10inclusive=direction[1],stableFloatAtTwoEnds=sum('conditionalUpperPct'in v for v in controls.values()),upperExceeded={c:len(v['reportedAboveUpper']) for c,v in controls.items() if v.get('reportedAboveUpper')},controls=controls),
 original21BSE=dict(observed=bse['bse']['observed'],recomputedDifferences=len(bse['independent']['differences']),pages=18,availableAfterLastSourceMs=delay),
 original22SSE=replayed,scope='Boundary values joined to seven actual Dec 23 retained snapshots. Ranges are the original independent comparison script. They are not new criteria. The raw turnover denominator at each tick was not available here. Comparison only: if the two surrounding floats were in effect, volumes were cumulative and comparable, and daily venue volume was an upper bound, a reported percentage above that bound is inconsistent. Those assumptions do not establish daily effective float or provider error. The BSE workbook was available later. Shanghai checks assume a constant comparable float and rounding to the visible baseline precision. No inferred float is inserted into the system.')
print(json.dumps(summary,ensure_ascii=False,indent=2))
