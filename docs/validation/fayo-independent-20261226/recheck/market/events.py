"""23.a Descriptive publication windows and current receipts. These are never historical journal imports."""
from panel import *
import subprocess
def document(raw,name):
 b=(Path(raw)/name).read_bytes();m=meta(raw,name)
 assert m['sha256']==H(b) and m['status']==200
 return m,b
def epoch(t):return int(dt.datetime.fromisoformat(t).timestamp()*1000)
def rate(a,b):
 assert min(a,b)>0
 return round((b/a-1)*100,6)
def inspect(raw,out):
 notices=[]
 for archive in ['timed','revised']:
  for d in json.loads((Path(out)/(archive+'.json')).read_text())['documents']:
   chain='1225382978' if archive=='revised' else str(d['id'])
   notices.append(dict(d,chain=chain,category='issuer-reply' if archive=='revised' else 'ex-dividend'))
 m,b=document(raw,'corrections.json');items=json.loads(b)['data']
 for code,i,category,excerpt,checks in [
  ('301275',1225480938,'tariff-refund','发行人披露美国子公司累计取得关税和利息退回 2,310.64 万美元。协商分配及审计结果待定。',['2,310.64万美元','15,683.00万元','协商分配']),
  ('300558',1225480965,'overseas-partner','发行人披露境外合作伙伴公布项目进展。',['贝达药业','EyePoint'])]:
  entry=next(r for r in items if r['annId']==i)
  assert entry['secCode']==[code] and entry['publishTime'].startswith('2026-08-18 20:')
  em,eb=document(raw,'policy'+str(i)+'.pdf')
  pm,pb=document(raw,'policy'+str(i)+'-mirror.pdf')
  assert eb==pb and eb.startswith(b'%PDF') and em['url'].endswith(entry['attachPath']) and pm['url'].endswith('/'+str(i)+'.PDF')
  text=subprocess.check_output(['pdftotext','-layout',str(Path(raw)/('policy'+str(i)+'.pdf')),'-'])
  plain=re.sub(r'\s','',text.decode())
  assert all(s in plain for s in [code]+checks)
  publishedAt=epoch(entry['publishTime'].replace(' ','T')+'+08:00')
  knownAt=max(epoch(x['knownAt']) for x in (m,em,pm))
  assert publishedAt<knownAt
  notices.append(dict(symbol=code,id=i,chain=str(i),category=category,title=entry['title'],operatorNote=excerpt,
    venuePublicationShanghai=entry['publishTime'],publishedAt=publishedAt,revisedAt=None,firstCatalogueReceipt=m['knownAt'],
    exchangeReceipt=em['knownAt'],mirrorReceipt=pm['knownAt'],pairKnownAt=knownAt,catalogueSha=m['sha256'],
    bodySha=em['sha256'],excerptSourceSha=H(text),issuer=em['url'],mirror=pm['url']))
 return sorted(notices,key=lambda x:x['pairKnownAt'])
def run(repo,local,raw,out):
 notices=inspect(raw,out)
 calbytes=(Path(repo)/'V6_BO/config/research-calendar-2026.json').read_bytes()
 cal=json.loads(calbytes)
 dates=[x['date'] for x in cal['sessions'] if x['open']]
 books={};prices=defaultdict(dict);bars=[]
 for role,which,head,key,wanted in [
  ('stock','quotes','stock','证券代码',{n['symbol'] for n in notices}),
  ('index','indices','index','指数代码',{'399006','399106'})]:
  files=[p.stem for p in Path(local).glob('events-'+head+'*.csv')]+['window-'+head]+[p.stem for p in Path(local).glob(which+'2026-*.csv')]
  for file in sorted(files):
   m,_=document(raw,file+'.xlsx')
   books[file]=dict(sha=m['sha256'],knownAt=m['knownAt'])
   for r in read(local,file):
    c,t=r[key],r['交易日期']
    if c not in wanted:continue
    assert t in dates and t not in prices[c]
    p,o,z=[number(r[k]) for k in ('前收','开盘','今收')]
    prices[c][t]=(p,o,z,file,r['line'])
    if role=='stock' and all(x and x>0 for x in (o,z)):
     bars.append(dict(code=c,role='stock',date=t,period='日K',priceBasis='unadjusted',source='szse-official-daily',
         open=float(o),high=float(number(r['最高'])),low=float(number(r['最低'])),close=float(z),
         knownAt=epoch(m['knownAt']),receiptHash=m['sha256']))
 write_json(local,'event-bars.json',sorted(bars,key=lambda x:(x['code'],x['date'])))
 bm,bb=document(raw,'allshare-index.json')
 idx=json.loads(bb)['data']['sh000985'];assert idx['qt']['sh000985'][1:3]==['中证全指','000985']
 books['allshare-index']=dict(sha=bm['sha256'],knownAt=bm['knownAt'])
 for j,row in enumerate(idx['day']):
  t,o,z=row[:3]
  assert t in dates and t not in prices['000985']
  prices['000985'][t]=(None,D(o),D(z),'allshare-index',j)
 changes=[]
 for code in sorted({n['symbol'] for n in notices}):
  relevant=[d for d in dates if '2026-06-22'<=d<='2026-12-25']
  assert len(prices[code])==len(relevant)
  for last,t in zip(relevant,relevant[1:]):
   z=prices[code][last][2];p=prices[code][t][0]
   if z!=p:changes.append(dict(symbol=code,prior=last,priorClose=float(z),day=t,reference=float(p)))
 for c,cash in [('300497','0.05'),('300824','0.0844873')]:
  p=prices[c]['2026-08-24'][0];z=prices[c]['2026-08-21'][2]
  assert (z-D(cash)).quantize(D('.01'),rounding=decimal.ROUND_HALF_UP)==p
 outcomes=[]
 for n in notices:
  c=n['symbol'];t=n['venuePublicationShanghai'][:10]
  assert n['venuePublicationShanghai'][11:]>'15:00:00' and t in dates
  start=dates.index(t)+1
  for horizon in (1,5,20,60):
   win=dates[start:start+horizon];assert len(win)==horizon
   a,b=win[0],win[-1]
   ce=[x['day'] for x in changes if x['symbol']==c and x['day'] in win]
   unavailable=[d for d in win if prices[c][d][1] is None or prices[c][d][1]<=0]
   moved=ce or unavailable
   before=prices[c][t]
   op,cl=prices[c][a],prices[c][b]
   rawmove=rate(op[1],cl[2]) if not unavailable else None
   row=dict(document=n['id'],code=c,category=n['category'],releaseShanghai=n['venuePublicationShanghai'],
    horizon=horizon,fromDate=a,toDate=b,days=len(win),
    beforeClose=float(before[2]),beforeOpenToClosePct=float(rate(before[1],before[2])),
    firstOpen=float(op[1]),lastClose=float(cl[2]),firstGapVsReferencePct=float(rate(op[0],op[1])),
    referenceBreaks='/'.join(ce),noOpen='/'.join(unavailable),
    rawMovePct=None if moved else float(rawmove),stockStart=op[3]+'#'+str(op[4]),stockEnd=cl[3]+'#'+str(cl[4]))
   used={prices[c][d][3] for d in win+[t]}
   for k in ['000985','399006','399106']:
    series=prices[k];base=series[a];end=series[b]
    assert all(d in series for d in win)
    used.update(series[d][3] for d in win)
    change=rate(base[1],end[2]);row['benchmark'+k+'Pct']=float(change)
    row['spread'+k+'Pp']=None if moved else float(rawmove-change)
   row['comparisonKnownAtUtc']=max([books[f]['knownAt'] for f in used]+[n['exchangeReceipt'],n['mirrorReceipt']])
   outcomes.append(row)
 write_csv(out,'event-prices.csv',outcomes)
 result=dict(calendarSHA=H(calbytes),calendarFirstObserved=cal['firstObservedAt'],sourceDocs=notices,
  periods=[1,5,20,60],receivedAsResearchOnly=True,canTrade=False,backdated=False,receipts=books,
  rule='Publication clock for a retrospective price comparison only. Start next official open, end at horizon close. No causality or executable return. Do not infer an earlier FAYO receipt from a venue publication.',
  benchmark='000985 is Tencent unadjusted all-A index. 399006 and 399106 are SZSE daily price indices. Spreads are percentage point differences.',
  breaks=changes,windows=len(outcomes),rawPriceComparisons=sum(r['rawMovePct'] is not None for r in outcomes),
  noComparison='Blank for a change in previous-close reference or no valid opening. Other raw movements are unadjusted price comparisons, not proof of no corporate actions.',
  corporateActionCheck='8/24 ex-date 300497 17.32 minus 0.05 equals 17.27. 300824 7.63 minus 0.0844873 rounds to 7.55.',
  eventBoundary='The US tariff refund and partner releases are issuer news. None is a timestamp for the underlying foreign decision. The three responses each have distinct edition clocks and are not independent issuer events.')
 write_json(out,'events.json',result)
if __name__=='__main__':run(*sys.argv[1:])
