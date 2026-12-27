"""Offline replay for FN093. Pass #1151 root and business/web. Keep licensed originals outside the evidence tree."""
import os,sys,json,gzip,hashlib,math,statistics,subprocess,re
from decimal import Decimal as Q
from pathlib import Path
from datetime import datetime as DT
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);P=D/'fn093';O=Path(__file__).parent
C=Path(sys.argv[1]);B=Path(sys.argv[2]);sha=lambda b:hashlib.sha256(b).hexdigest()
read=lambda p:json.loads(p.read_bytes())
src={}
def get(key,file,info=None):
 raw=file.read_bytes();m=read(info or Path(str(file)+'.meta'))
 assert sha(raw)==m['sha256'] and len(raw)==m.get('bytes',m.get('size')) and str(m.get('http',m.get('status')))=='200'
 src[key]=dict(sha256=m['sha256'],knownAt=m.get('knownAt',m.get('receivedAt')),bytes=len(raw),url=m['url'],form=m.get('form'))
 return raw
def factors(c,v,a):
 # All ratios use exact cents and integral shares before casting for statistics.
 change=lambda x:[float(y/z-1)for y,z in zip(x[1:],x)]
 r=change(c);l=[math.log1p(float(Q(y)/Q(z))) for y,z in zip(v[1:],v)]
 weights=[abs(y)*z for y,z in zip(r,v[1:])]
 ratio=lambda x:float((x[-1]-x[0])/sum(abs(i-j)for i,j in zip(x[1:],x)))
 return dict(qlib_cord20=statistics.correlation(r,l),qlib_vsumd20=ratio(v),qlib_wvma20=statistics.stdev(weights)/statistics.fmean(weights),amihud_illiq20_rmb=statistics.fmean(abs(y)/z for y,z in zip(r,a[1:])),qlib_sumd20=ratio(c))
X=json.load(gzip.open(D/'extended.json.gz'));M=read(D/'memo84.json');days=[d for d in X['calendar']if '2026-11-20'<=d<='2026-12-18'];assert len(days)==21 and set(days)<=set(M['days'])
old=read(C/'docs/validation/fayo-1149-factors-scope.json');assert days[-1]==old['day']
summary=dict(pin='649386b78cd12f41f0698da6368d01a2973d6f23',asOf=days[-1],first=days[0],count=len(days),originalBatch=old['batchSha256'],scope='Late historical reassembly, no inference of original receipt or weight changes.',szseSources=[q for q in X['sources']if q['name'].startswith('quotes')and q['name'][6:16]<=days[-1] and q['name'][16:26]>=days[0]],exMemoSha256=sha((D/'memo84.json').read_bytes()),sources=src,stocks={})
directory=json.loads(get('sse-directory',D/'retry-600519.json'))
notice=json.loads(get('cninfo-notice',P/'issuer.json'))['announcements'][0]
entry,=[r for r in directory['result']if '权益分派实施' in r['TITLE']]
assert entry['SECURITY_CODE']==notice['secCode']=='600519' and entry['TITLE']==notice['announcementTitle'] and entry['SSEDATE'] in notice['adjunctUrl']
pdf=get('issuer-pdf',P/'issuer.pdf')
assert src['issuer-pdf']['url'].endswith(notice['adjunctUrl'])
txt=''.join(subprocess.check_output(['pdftotext','-layout',str(P/'issuer.pdf'),'-']).decode().split())
assert all(t in txt for t in ['600519','2026年中期权益分派实施公告','每股现金红利25.60元','2026/12/17－2026/12/182026/12/18','差异化分红送转：否','1,250,081,601股','32,002,088,985.60元'])
div=Q('25.60')
assert div*1250081601==Q('32002088985.60')
summary['cash']=dict(sseDate=entry['SSEDATE'],sseAddedLocal=entry['ADDDATE'],announcementId=notice['announcementId'],pages=[1,2],record='2026-12-17',ex='2026-12-18',payment='2026-12-18',perShareCNY=float(div),shares=1250081601,differential=False)
stocks=[]
for pref,code in [('sz','002045'),('sh','600519')]:
 key=pref+code;sz=pref=='sz'
 screen=json.loads(get(code+'-directory',P/(code+'.issuer.json')))
 rr=screen['announcements'];assert len(rr)==screen['totalAnnouncement'] and not screen['hasMore'] and all(a['secCode']==code for a in rr)
 events=[a['announcementId']for a in rr if re.search(r'权益分派实施|除权除息|转增股本实施|送股实施|配股实施|股票拆细|合并股份',a['announcementTitle'])]
 assert events==([]if sz else[notice['announcementId']])
 t=json.loads(get(code+'-adjusted',P/(key+'.qfq.json')))['data'][key]['qfqday']
 h=json.loads(get(code+'-reported',P/(key+'.raw.json')if sz else D/'sohu600519.json',None if sz else D/'sohu600519.meta').decode('gb18030'))[0]['hq']
 s=json.loads(get(code+'-shares',P/(key+'.sina.json')if sz else B/'review-600519.raw',None if sz else B/'review-600519.raw.json'))['result']['data']
 for rows,idx in [(t,0),(h,0),(s,'day')]:
  assert sorted(r[idx]for r in rows if days[0]<=r[idx]<=days[-1])==days
 t={r[0]:r for r in t};h={r[0]:r for r in h};s={r['day']:r for r in s}
 raw=[];adj=[];vt=[];vh=[];volume=[];amount=[];bars=[];szdiff=[];prev=None;szOHLC=0
 for day in days:
  x,y,z=s[day],h[day],t[day]
  p=tuple(Q(x[q])for q in ['open','high','low','close'])
  assert p==tuple(Q(y[q])for q in [1,6,5,2])
  delta=Q(0) if sz or day>=summary['cash']['ex'] else div
  q=tuple(Q(z[k])for k in [1,3,4,2])
  assert q==tuple(v-delta for v in p)
  if prev is not None:assert p[3]-Q(y[3])==prev-(div if not sz and day==summary['cash']['ex'] else Q(0))
  prev=p[3];raw.append(p[3]);adj.append(q[3])
  v=int(x['volume']);a=Q(y[8])*10000;assert a==int(a)and v>0 and p[2]-Q('.01')<=a/v<=p[1]+Q('.01')
  volume.append(v);amount.append(int(a));vt.append(int(Q(z[5])*100));vh.append(int(Q(y[7])*100))
  if sz:
   i=X['calendar'].index(day);a1=X['prices'][code][i];a0=X['prices'][code][i-1]
   assert a1[1]==a0[5] and code not in M['events'][day]
   szOHLC+=sum(Q(z)/100==r for z,r in zip(a1[2:6],p))
   szdiff.append([a1[7]-v,a1[8]-int(a)])
  bars.append(dict(symbol=code,date=day,open=float(q[0]),high=float(q[1]),low=float(q[2]),close=float(q[3]),volume=v,amount=int(a),amountMethod='reported',complete=True))
 prior=next(r for r in old['sources']if r['code']==code)
 st=summary['stocks'][code]=dict(directoryCount=len(rr),implementationIds=events,reportedOHLCMatches=84,qfqCashOHLCMatches=84,priorReferenceMatches=20,reportedVWAPInRangeWithOneCentTolerance=21,volumeSharesLast=volume[-1],reportedTurnoverLastCNY=amount[-1],originalTHSLastCNY=prior['lastAmount'],turnoverDifferenceCNY=amount[-1]-prior['lastAmount'],priorRawClose=float(raw[-2]),priorQfqClose=float(adj[-2]),lastClose=float(adj[-1]),expected=factors(adj,volume,amount),controlRaw=factors(raw,volume,amount))
 for vendor,v in [('sohu',vh),('tencent',vt)]:
  gaps=[abs(i-j) for i,j in zip(v,volume)]
  st[vendor+'Lots']=dict(nonidenticalShares=sum(bool(x)for x in gaps),maxAbsShares=max(gaps),factorsIfRounded=factors(adj,v,amount))
 if sz:st['venueAllMethods']=dict(ohlcEqual=szOHLC,noExMemoAndUnbrokenReference=len(days),volumeDifferenceOver100Shares=sum(abs(i)>100 for i,j in szdiff),lastVolumeDifferenceShares=szdiff[-1][0],lastAmountDifferenceCNY=szdiff[-1][1])
 stocks.append(dict(symbol=code,bars=bars))
vintage=max(math.ceil(DT.fromisoformat(m['knownAt']).timestamp()*1000)for m in [*src.values(),*summary['szseSources']]);summary['latestKnownAt']=vintage
for x in stocks:
 code=x['symbol'];source='Tencent qfq + Sina shares + Sohu reported turnover + CNInfo actions, cross-checked on 2026-12-27'
 dataset='fn093-'+sha(json.dumps([src,summary['exMemoSha256'],summary['szseSources'],code],sort_keys=True).encode())[:24]
 x['factorMetadata']=dict(source=source,datasetVersion=dataset,priceAdjustment='split-dividend-adjusted',volumeAdjustment='split-adjusted',adjustmentAsOf=vintage,volumeUnit='shares',amountUnit='CNY',amountBasis='actual-unadjusted-turnover',amountMethod='reported')
 for bar in x['bars']:bar['availableAt']=vintage
payload=dict(schemaVersion=1,asOf=days[-1],observedAt=vintage,tradingDates=days,stocks=stocks)
(P/'input.json').write_text(json.dumps(payload,separators=(',',':')));summary['privateFileSha256']=sha((P/'input.json').read_bytes())
(O/'fn093-data.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
for code,x in summary['stocks'].items():print(code,x)
