"""Read-only archive cross-check, explicit late receipts and exchange-date alignment."""
from pathlib import Path
from datetime import datetime as dt,timezone,timedelta
from decimal import Decimal as D,ROUND_HALF_UP
from collections import Counter
import gzip,hashlib,json,os,re,socket,subprocess,sys
assert __debug__ and {s for _,s in socket.if_nameindex()}=={'lo'}
root,helpers,raw,strategy,business=[Path(p).resolve() for p in sys.argv[1:]]
sys.path.insert(0,str(helpers))
from exchange import table,number
head=subprocess.check_output(['git','-C',root,'rev-parse','HEAD']).decode().strip()
assert head=='897c017768298a331107ed202c4399db5ee67882'
sha=lambda b:hashlib.sha256(b).hexdigest()
stamp=lambda t:dt.fromtimestamp(t/1000,timezone(timedelta(hours=8))).isoformat(timespec='milliseconds')
pct=lambda n:n.quantize(D('.01'),rounding=ROUND_HALF_UP)
source={}
def dig(f):
 b=f.read_bytes();source[str(f.relative_to(root))]=sha(b);return b
def check(f):return json.loads(dig(f))
def simple(x):return int(x) if D(x).to_integral_value()==D(x) else float(x)
def unique(rows,key):
 result={key(r):r for r in rows}
 assert len(result)==len(rows);return result
def one(g):
 rows=list(g);assert len(rows)==1;return rows[0]
def tally(zz):return {'count':len(zz),'same':sum(x==0 for x in zz),'min':simple(min(zz)),'max':simple(max(zz))}
base=root/'docs/validation/fayo-intelligence-quality-20261130/live-intake'
r=check(base/'receipt.json');c=check(base/'consumer-receipt.json')
index=check(base/'ARCHIVE_INDEX.json')
packs={}
for x in index['items']:
 b=dig(base/x['path'])
 if x['path'].endswith('.gz'):
  assert x['compressedSha256']==sha(b)
  b=gzip.decompress(b)
 assert len(b)==x['originalBytes'] and x['sha256']==sha(b)
 packs[x['path']]=json.loads(b)
d=packs['archive/000001.json.gz']['data'];day=d['tradeDate']
assert r['canTrade']==r['canNotify']==r['verifiedLive']==False and not r['externalMessagesSent']
assert r['sourceAsOf']==d['asOf']<=r['finishedAt']<=c['asOf']
assert r['symbol']==d['symbol']==c['symbol']=='600000' and day==c['tradeDate']=='2026-11-30'
assert d['sourceRefs']==c['sourceRefs'] and len(c['sourceRefs'])==8
refs=unique(c['sourceRefs'],lambda x:x['source'])
assert all(r['startedAt']<=q['receivedAt']<=d['asOf'] for q in refs.values())
assert refs['tencent']['hash']==r['history']['rawHash']==sha((base/'history-response.json').read_bytes())
assert d['observationHash']==r['observationHash'] and d['bundleHash']==r['evidenceBundleHash']
dig(base/'replay.cjs')
consumer=json.loads(subprocess.check_output(['node',base/'replay.cjs'],env={**os.environ,'FAYO_REPO_ROOT':str(root)}))
assert consumer['archiveIntegrity'] and consumer['networkCalls']==0 and consumer['messagesSent']==0
ctx=d['context'];lnk=ctx['linkage'];p=lnk['sentiment'];ix=ctx['indices']
assert lnk['sameMarketTradeDate'] and day==p['tradeDate']==lnk['tradeDate']==lnk['marketTradeDate']==ix['tradeDate']
assert ix['rawHash']==refs['eastmoney:marketFlow']['hash'] and ix['retrievedAt']==refs['eastmoney:marketFlow']['receivedAt']
assert lnk['indices']==ix['records'][-1]
assert not lnk['memberBoards'] and ctx['sectorContext']['current'] is None and ctx['marketLinkageEvidence'] is None
assert lnk['stockMainNetInflow']==-77250027 and p['complete']
results={'head':head,'consumer':consumer,'original':dict(day=day,started=stamp(r['startedAt']),asOf=stamp(d['asOf']),finish=stamp(r['finishedAt']),readback=stamp(c['asOf']),latestMsBeforeCutoff=d['asOf']-max(v['receivedAt'] for v in refs.values()),sources={k:dict(received=stamp(v['receivedAt']),hash=v['hash'],retainedProviderBytes=k=='tencent') for k,v in refs.items()},linkageStatus=lnk['status'],sectorRows=0,stockMainNetInflowNative=lnk['stockMainNetInflow'],sourceTimestamp=ix['sourceTimestamp'])}
# Directory count is literal JSON archive coverage, not an assertion of absence elsewhere.
scan=Counter();hit={}
for sub in ['docs/validation','V6_BO/docs/validation','V6_BO/integration']:
 for f in sorted((root/sub).rglob('*.json.gz')):
  if f.is_symlink():continue
  with gzip.open(f,'rb') as stream:b=stream.read(16*1024*1024)
  assert len(b)<16*1024*1024
  scan[sub]+=1
  tags=re.findall(rb'"(lastRoute|receivedGapMs|advancedReceived5To10|focusQuotes|pairToken|sourceAt|quoteAt|responses429|restrictionStatus|focusBatch|providerTime|originalAt|receivedAt|clockAt|dispatchAt|sourceTime|resumeAt|broadAmountCny|r0_net|sourceUpdatedAt|firstSeen)"\s*:',b)
  if tags:hit[str(f.relative_to(root))]=dict(tags=Counter(t.decode() for t in tags),sha256=sha(b))
assert sum(scan.values())==104
results['scan']=dict(gzipJson=scan,matchingLiteralKeysOnly=hit)
late={}
def receipt(f,m):
 a=json.loads(m.read_bytes());b=f.read_bytes()
 assert a['sha256']==sha(b) and str(a.get('status',a.get('http')))== '200'
 when=a.get('knownAt',a.get('receivedAt'))
 assert dt.fromisoformat(when).timestamp()>c['asOf']/1000
 late[f.name]=dict(knownAt=when,sha256=a['sha256'],meta=sha(m.read_bytes()),url=a['url'])
 return b
def workbook(f):
 receipt(f,Path(str(f)+'.meta'));return table(f)
# The exchange index cross-check compares value-for-value, not calendar projection.
verified=[]
indices=unique(ix['records'],lambda a:a['tradeDate'])
for f in sorted(raw.glob('indices2026-*.xlsx')):
 if f.name[7:17]>day:continue
 for a in workbook(f):
  k=a['交易日期']
  if a['指数代码']!='399001' or k not in indices: continue
  x=indices[k]
  verified.append(dict(day=k,close=number(a['今收'])==D(str(x['shenzhenClose'])),change=number(a['涨跌幅（%）'])==D(str(x['shenzhenChangePct']))))
assert len(set(a['day'] for a in verified))==len(verified)==65 and all(a['close'] for a in verified)
results['indices']=dict(retained=len(indices),matched=len(verified),start=min(a['day'] for a in verified),end=max(a['day'] for a in verified),equalClose=sum(a['close'] for a in verified),equalPercent=sum(a['change'] for a in verified),differentPctDates=[a['day']for a in verified if not a['change']])
# A close at the upper price does not establish the state of resting orders.
labels={}
for name in ['sealed','broken']:
 group=p[name]
 assert group['complete'] and group['totalCount']==group['fetchedCount']==len(group['symbols'])
 for symbol in group['symbols']:
  assert symbol not in labels;labels[symbol]=name
assert p['sealRate']==226/260 and p['breakRate']==34/260
rows=[v for v in workbook(raw/'quotes2026-11-302026-12-04.xlsx') if v['交易日期']==day and v['证券代码'].startswith(('00','30'))]
bars=unique(rows,lambda a:a['证券代码'])
sel={k:v for k,v in labels.items() if k.startswith(('00','30'))}
assert set(sel)<=set(bars)
matrix=Counter();examples=[];outside=Counter()
for symbol,x in sorted(bars.items()):
 prior=number(x['前收']);hi=number(x['最高']);close=number(x['今收'])
 ref=pct(prior*(D('1.1')if symbol.startswith('00')else D('1.2')))
 tag=sel.get(symbol,'absent')
 derived='closeAtUpper' if close==ref else 'highOnly' if hi==ref and close<ref else 'other'
 matrix[tag+'-'+derived]+=1
 if tag=='broken' and derived=='closeAtUpper':
  examples.append(dict(code=symbol,venueLine=x['line'],previous=str(prior),ordinaryUpper=str(ref),high=str(hi),close=str(close),pool=tag))
 if tag=='absent' and derived!='other':outside[('ST' if 'ST' in x['证券简称'] else 'otherName')+'-'+derived]+=1
assert [v['code']for v in examples]==['002144','002472']
results['pool']=dict(total=len(labels),shenzhen=len(sel),dailyRows=len(bars),dayPriceComparisons=matrix,unlistedPriceTouches=outside,conflictsWithCloseOnlyDefinition=examples,scope='Venue daily reference, default 10% or 20% and cent rounding. No status or no-limit deduction. Neither an intraday opening nor a resting bid queue can be proved by the daily high or close. No member list was backfilled into the old decision.')
# Stored source and later independent price checks. Keep native units separate.
def trio(code):
 tx,so=[strategy/(stem+code+'.json') for stem in ('tencent','sohu')]
 si=business/('review-'+code+'.raw')
 a=json.loads(receipt(tx,tx.with_suffix('.meta')))
 b=json.loads(receipt(so,so.with_suffix('.meta')).decode('gb18030'))[0]
 c=json.loads(receipt(si,Path(str(si)+'.json')))['result']
 assert a['code']==b['status']==c['status']['code']==0 and b['code']=='cn_'+code and 'symbol=sh'+code+'&' in late[si.name]['url']
 return unique(a['data']['sh'+code]['day'],lambda r:r[0]),unique(b['hq'],lambda r:r[0]),unique(c['data'],lambda r:r['day'])
def compare(code,reference):
 tx,so,si=trio(code)
 prices=Counter();tQty=[];sQty=[];siQty=[]
 for day,y in reference.items():
  t=tx[day];s=so[day];a=si[day]
  base=tuple(D(str(z)) for z in y[:4])
  prices['tencent']+=int(tuple(D(t[i])for i in (1,2,3,4))==base)
  prices['sohu']+=int(tuple(D(s[i])for i in (1,2,6,5))==base)
  prices['sina']+=int(tuple(D(a[i])for i in ['open','close','high','low'])==base)
  shares=D(str(y[4]))
  tQty.append(D(t[5])*100-shares);sQty.append(D(s[7])*100-shares);siQty.append(D(a['volume'])-shares)
 return dict(bars=len(reference),sameOHLC=prices,tencentTimes100MinusReferenceShares=tally(tQty),sohuTimes100MinusReferenceShares=tally(sQty),sinaMinusReferenceShares=tally(siQty)),so
tx0=packs['history-response.json']['data']['sh600000']['day']
old=unique(tx0,lambda a:a[0]);assert len(old)==len(d['bars'])==120
a600000={}
for b in d['bars']:
 k=b['date'];a=old[k]
 assert b['knownAt']==refs['tencent']['receivedAt']
 vals=[b[n] for n in ['open','close','high','low','volume']]
 assert list(map(lambda n:D(str(n)),vals))==[D(a[1]),D(a[2]),D(a[3]),D(a[4]),D(a[5])*100]
 a600000[k]=vals
results['600000'],_=compare('600000',a600000)
# Two SDK reports have an observation time, but no request subclocks.
base=root/'V6_BO/integration'
old1,old2=[check(base/(n+'.json')) for n in ['optional-live-result','optional-final-live-result']]
def fund(o):
 assert o['code']=='600519' and o['canTrade']==o['verifiedLive']==False
 u=one(v['data']for v in o['sources'] if v['provider']=='efinance'and v['status']=='observed')
 assert u['upstream']=='eastmoney' and u['sdkVersion']=='0.5.9' and u['priceAdjustment']=='unadjusted-requested'
 assert u['intradayFinalityVerified']==False and u['flows']['status']=='observed'
 return u
first,last=fund(old1),fund(old2)
assert first['bars']==last['bars'] and first['flows']==last['flows'] and last['flowQueryRangeApplied']==False
daily=unique(last['bars'],lambda r:r['日期'])
records=unique(last['flows']['records'],lambda r:r['日期'])
assert len(daily)==5 and len(records)==20 and set(daily)<=set(records)
vals={k:[r['开盘'],r['收盘'],r['最高'],r['最低'],100*r['成交量']] for k,r in daily.items()}
cmp,so=compare('600519',vals)
money=['主力净流入','小单净流入','中单净流入','大单净流入','超大单净流入']
ratio=['主力净流入占比','小单流入净占比','中单流入净占比','大单流入净占比','超大单流入净占比']
dp=lambda x:D(str(x))
core=[];partition=[];amounts=[];ratios=0;own=0;close=0;variation=0
for k,r in records.items():
 assert r['股票代码']=='600519' and r['股票名称']=='贵州茅台'
 amounts5=[dp(r[z])for z in money];pct5=[dp(r[z])for z in ratio]
 core.append(amounts5[0]-amounts5[3]-amounts5[4]);partition.append(sum(amounts5[1:]))
 count=lambda n:sum(pct(x*100/n)==y for x,y in zip(amounts5,pct5))
 roundedAmount=D(so[k][8])*10000
 ratios+=count(roundedAmount)
 close+=int(dp(r['收盘价'])==D(so[k][2]));variation+=int(dp(r['涨跌幅'])==D(so[k][4].rstrip('%')))
 if k in daily:
  bar=daily[k];own+=count(dp(bar['成交额']));amounts.append(dp(bar['成交额'])-roundedAmount)
  assert bar['收盘']==r['收盘价'] and bar['涨跌幅']==r['涨跌幅'] and bar['股票代码']=='600519'
assert ratios==100 and own==25 and not any(core)
v=one(q for q in check(base/'public-endpoint-audit-20261106.json')if q['name']=='资金流日线')
assert v['http']==200 and v['rc']==0 and "'code': '600519'" in v['sample'] and "'market': 1" in v['sample']
parts=v['sample'].split("'klines': ['")[1].rstrip(',').split(',')
assert parts[0]=='2026-11-05' and len(parts)==11
assert [D(x) for x in parts[1:]]==[dp(records[parts[0]][k]) for k in money+ratio]
results['600519']=dict(observedAt=[stamp(p['observedAt']) for p in (old1,old2)],sameSdkOutputs=True,savedReportsOfSameUpstream=2,observedBars=cmp,stockReports=len(records),first=min(records),last=max(records),SDKRangeApplied=False,unadjustedDaily=True,mainMinusLargeAndSuper=tally(core),sumSmallMidLargeSuper=tally(partition),sohuCloseMatched=close,sohuPctMatched=variation,amountSDKMinusSohuCny=tally(amounts),ownTwoDecimalRatiosMatched=own,sohuTwoDecimalRatiosMatched=ratios,partialEndpointReport=dict(day=parts[0],numericFields=10,identityMatched=True,retainedCompleteResponse=False))
results['lateSourceMetadata']=late
results['repoInputs']=source
results['limits']=['Official index and cross-feed day comparisons were received in December. No cross-provider data were attached to an earlier timestamp.','A reported net flow is an estimate of size categories. The amount was not a fill or cash flow in a real account. The two SDK reports share a data provider.','Original raw fields for Eastmoney 600000 are unavailable, apart from hashes, a projected net and index and limit lists. 600519 upstream snippet covers only ten fields on one day. The 20 raw-equivalent SDK rows must not be called the exact 15-column endpoint response.']
print(json.dumps(results,ensure_ascii=False,indent=2))
