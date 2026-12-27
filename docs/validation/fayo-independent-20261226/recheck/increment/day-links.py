"""Held original SZSE books, public pool observations and flow ending 14:57. No imputation of missing market data."""
from pathlib import Path
from datetime import datetime as dt
from decimal import Decimal as D,ROUND_HALF_UP
from itertools import combinations
from statistics import correlation
from collections import Counter
import base64,sys,hashlib,csv,json
repo,held,local,raw,flows,scratch,out=map(lambda s:Path(s).resolve(),sys.argv[1:8])
assert not scratch.is_relative_to(repo) and not out.is_relative_to(repo)
sys.path.insert(0,str(held))
from exchange import table
date='2026-12-25'
def H(b):return hashlib.sha256(b).hexdigest()
def t(s):return int(dt.fromisoformat(s).timestamp()*1000)
def n(s):return D(str(s).replace(',',''))
def p(f,k):return n(f[k])
def pct(x):return (100*x).quantize(D('.01'),rounding=ROUND_HALF_UP)
def write(f,d,private=False):((scratch if private else out)/f).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
def data(f,rows):
 with (out/f).open('w',newline='') as stream:
  w=csv.DictWriter(stream,fieldnames=rows[0],lineterminator='\n');w.writeheader();w.writerows(rows)
sources={}
def item(f):
 path=raw/f
 m=json.loads((raw/(f+'.meta')).read_bytes());b=path.read_bytes()
 assert H(b)==m['sha256']
 sources[f]=dict(hash=m['sha256'],knownAt=m['knownAt'])
 return path
def one(g):
 a=list(g);assert len(a)==1;return a[0]
ids=['399001','399010','399106','399330','399346','399348']
members={};scope={};universe={}
for k in ids:
 ref=('component' if k=='399330' else 'index'+k)+'.json'
 meta=json.loads(item(ref).read_bytes())[0]['metadata'];file='index'+k+'.xlsx'
 assert meta['subname'].startswith(k+' ') and meta['subname'].endswith(' '+date)
 rows={x['证券代码']:x for x in table(item(file))}
 assert len(rows)==meta['recordcount']
 members[k]=sorted(c for c,r in rows.items()if r['计算标志']=='1')
 scope[k]=dict(rows=len(rows),priceMembers=len(members[k]),notPrice=sorted(set(rows)-set(members[k])),firstPairedMs=max(t(sources[f]['knownAt'])for f in (ref,file)))
 if k=='399106':universe=rows
assert scope['399106']['notPrice']==['301639']
prices={};indCodes={'C':'399233','E':'399235','I':'399239','L':'399242','N':'399244'}
for f in sorted(raw.glob('indices2026-*.xlsx')):
 for r in table(item(f.name)):
  code=r['指数代码']
  if code not in ids and code not in indCodes.values():continue
  row=prices.setdefault(r['交易日期'],{})
  assert code not in row
  row[code]=dict(volCNY=int(p(r,'成交金额(亿元)')*10**8),pct=float(p(r,'涨跌幅（%）')),openToClose=float(p(r,'今收')/p(r,'开盘')-1),name=r['指数简称'],line=r['line'],receivedAt=t(sources[f.name]['knownAt']))
days=sorted(prices)
assert days[-1]==date and len(days)==84 and all(set(ids)<=set(prices[day])for day in days)
overlap=[]
for x,y in combinations(ids,2):
 X,Y=set(members[x]),set(members[y])
 u,v=([prices[d][k]['pct']for d in days]for k in (x,y))
 k=i=0
 for zz in [u,v]:
  assert len(zz)==len(days)
 k=correlation(u,v)
 i=correlation(u[-20:],v[-20:])
 overlap.append(dict(left=x,right=y,shared=len(X&Y),union=len(X|Y),jaccard=round(len(X&Y)/len(X|Y),9),returnPairs=len(days),publishedCorrelation84=round(k,9),publishedCorrelation20=round(i,9)))
assert len(overlap)==15
data('index-pairs.csv',overlap)
inputRows=[]
for d in days:
 sectors=[dict(category='industry',code=k,name=prices[d][k]['name'],quoteDate=d,changePct=prices[d][k]['pct'],
      **(dict(members=members[k],membershipComplete=True,membersObservedAt=scope[k]['firstPairedMs'])if d==date else {}))for k in ids]
 # Explicitly detached protocol control only: "industry" is a test wrapper, not issuer identity.
 received=max([prices[d][k]['receivedAt']for k in ids]+[q['membersObservedAt']for q in sectors if 'membersObservedAt'in q])
 inputRows.append(dict(tradeDate=d,observedAt=received,source='SZSE-reported-index-control',classificationVersion='index-code-only',returnMethod='published-daily-index-change',sectors=sectors))
# Verify each pool item against received bytes, preserving the full 39 in coverage.
ctx=(local/'public-context.json').read_bytes();summary=json.loads((held/'public-context.json').read_bytes())
assert H(ctx)==summary['rawResultHash']
archive=json.loads(ctx);pools=archive['limitPools']
assert pools['tradeDate']==date and pools['complete'] and not pools['overlapDetected']
pmap={}
for k,size in [('sealed',24),('broken',15)]:
 rawrow=one(x for x in archive['rawEvidence']if x['source']=='eastmoney:'+k)
 b=base64.b64decode(rawrow['data'],validate=True);assert H(b)==rawrow['sha256']
 rawdata=json.loads(b);assert rawdata['rc']==0 and rawdata['data']['qdate']==20261225
 assert size==int(rawdata['data']['tc'])==len(rawdata['data']['pool'])==len(pools[k]['records'])
 for j,(a,q) in enumerate(zip(rawdata['data']['pool'],pools[k]['records']),1):
  assert a['c']==q['symbol'] and q['symbol'] not in pmap and int(q['firstSealTime'])==a['fbt']
  assert n(a['p'])==n(q['price'])*1000
  pmap[q['symbol']]=(k,j,q)
# The A and B instruments are separate for sector totals, never mixed in a single A float denominator.
book='quotes2026-12-212026-12-25.xlsx'
bars={r['证券代码']:r for r in table(item(book))if r['交易日期']==date}
assert set(bars)-set(universe)=={'140001','140008'}and set(universe)<=set(bars)
sect='industry2026-12-25.xlsx'
industry={chr(i+65):r for i,r in enumerate(table(item(sect)))if r['行业名称']!='总计'}
assert len(industry)==19
base=repo/'docs/validation/fayo-data-capability-20261211/real-intake-20261212/sources'
early={r['A股代码']:r for r in table(base/'szse-xlsx.raw.gz')}
fixed=t(json.loads((base/'szse-xlsx.meta.json').read_bytes())['observedAt'])
chosen=set(pmap)&set(universe);assert len(chosen)==24
sh=set(pmap)-chosen;assert len(sh)==15 and all(c.startswith('6')for c in sh)
assert all(early[c]['所属行业'][0]==universe[c]['行业'][0]for c in chosen)
byGroup=[];combined=[];inputs=[];allmatch=0
for key,group in industry.items():
 m={c for c in universe if universe[c]['行业'][0]==key}
 assert len(m)==int(p(group,'股票数(只)'))
 amountErr=sum(p(bars[c],'成交金额(万元)')*10000 for c in m)-p(group,'成交金额(元)')
 volumeErr=sum(p(bars[c],'成交量(万股)')*10000 for c in m)-p(group,'成交量')
 assert abs(amountErr)<=100*len(m) and abs(volumeErr)<=100*len(m)
 allmatch+=1
 hit=chosen&m
 if not hit:continue
 ref=indCodes[key];z=prices[date][ref]
 fixedA=sorted(c for c in early if early[c]['所属行业'][0]==key)
 currentA=[c for c in m if not c.startswith('2')]
 usable=[c for c in fixedA if c in bars and p(bars[c],'开盘')>0 and p(bars[c],'成交量(万股)')>0]
 period=lambda c:p(bars[c],'今收')/p(bars[c],'开盘')-1
 stockReturns={c:period(c)for c in usable}
 mean=sum(stockReturns.values())/len(stockReturns)
 stats=Counter(pmap[c][0]for c in hit);membersPer={k:len(hit&set(members[k]))for k in ids}
 byGroup.append(dict(group=key,name=group['行业名称'],instruments=len(m),fixedA=len(fixedA),observedA=len(currentA),added=len(set(currentA)-set(fixedA)),dropped=len(set(fixedA)-set(currentA)),usable=len(usable),sealed=stats['sealed'],broken=stats['broken'],indexRef=ref,indexName=z['name'],publishedClosePct=z['pct'],sectorIndexMinusIndustryCNY=int(z['volCNY']-p(group,'成交金额(元)')),amountDeltaCNY=int(amountErr),volumeDeltaShares=int(volumeErr),pairedIndices=membersPer))
 for c in sorted(hit):
  k,j,q=pmap[c];r=bars[c]
  assert p(r,'今收')==n(q['price'])
  assert abs(p(r,'涨跌幅（%）')-n(q['changePct']))<=D('.0052')
  assert p(r,'最高')==(n(q['price']) if k=='sealed'else n(q['limitUpPrice']))
  rank=1+sum(x>stockReturns[c]for x in stockReturns.values())
  combined.append(dict(code=c,kind=k,position=j,quoteLine=r['line'],componentRow=universe[c]['line'],priorMemberRow=early[c]['line'],asOfLabel=key,industryRow=group['line'],index=ref,indexRow=z['line'],indexChangePct=z['pct'],benchChangePct=prices[date]['399106']['pct'],poolsSamePrice=True,indexPriceMembership='|'.join(k for k in ids if c in members[k]),historicalOpenToCloseRank=rank,eligiblePrices=len(usable),fixedMembership=len(fixedA)))
  inputs.append(dict(code=c,key=key,independentRank=rank,available=len(usable)))
 inputs.append(dict(key=key,stockData=[dict(symbol=c,**{'return':round(float(v),12)})for c,v in stockReturns.items()],members=fixedA,mean=float(mean)))
assert len(combined)==24 and set(x['group']for x in byGroup)==set(indCodes)
data('crosswalk.csv',combined)
# 000837 is in the independently collected broken-pool records.
q=pmap['000837'][2]
f='full000837.json';m=json.loads((flows/(f+'.meta')).read_bytes());b=(flows/f).read_bytes()
assert m['sha256']==H(b) and m['http']=='200' and 'sz000837'in m['url']
r=json.loads(b)
seq=list(reversed(r[1]));assert len(seq)==int(r[0])==238
assert all(v['opendate']==date and n(v['inamount'])-n(v['outamount'])==n(v['netamount']) and 'r0_net'not in v for v in seq)
assert sorted({v['ticktime']for v in seq})==[v['ticktime']for v in seq]
limit=n(q['limitUpPrice']);atLimit=[n(v['trade'])==limit for v in seq]
assert atLimit[0]and seq[0]['ticktime'].replace(':','')==q['firstSealTime']=='093000'
crossings=[seq[j]['ticktime']for j in range(1,len(seq))if atLimit[j-1] and not atLimit[j]]
assert len(crossings)==4 and q['breakCount']==6
firstPositive=next(x['ticktime']for x in seq if n(x['netamount'])>0)
stock=bars['000837']
assert n(q['price'])==p(stock,'今收')==D('13.29')
provenance=dict(sourceHash=H(b),firstSeenUtc=m['knownAt'],clockConfirmedAtSource=False,poolReceiptMs=pools['broken']['firstObservedAt'],day=date,code='000837',priceAtFirstSealAgrees=True,firstSealLabel=seq[0]['ticktime'],samples=len(seq),exactlyAtLimit=sum(atLimit),observedExits=crossings,poolBreaks=q['breakCount'],firstNetSign='negative'if n(seq[0]['netamount'])<0 else 'other',firstPositiveMinuteLabel=firstPositive,lastMinuteLabel=seq[-1]['ticktime'],lastMinusCloseFen=int((n(seq[-1]['trade'])-p(stock,'今收'))*100),r0Amounts=0,nativeCloseFlowEligible=False)
write('day-links.json',dict(day=date,sourceHashes=sources,scope=scope,poolInputHash=H(ctx),totalPool=len(pmap),matched=len(chosen),unmatchedShanghai=len(sh),matchedAllIndustryRows=allmatch,sectors=byGroup,stockFlow=provenance,notes='Descriptive retrospective daily joins only. Official industry indexes are displayed as references, not claimed to have these exact industry-report members. Pool timestamps are clock labels, not arrival times. Current-membership overlap applies to Dec 25, not the preceding 83 sessions.'))
write('inputs.json',dict(priceRows=inputRows,market=prices[date]['399106'],fixedAt=fixed,availableAt=max(prices[date]['399106']['receivedAt'],t(sources[book]['knownAt'])),stockGroups=inputs,subsequentObserved=scope['399106']['firstPairedMs']),True)
