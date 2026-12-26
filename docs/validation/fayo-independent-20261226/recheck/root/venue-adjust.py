"""Narrow, independently priced issuer examples. Current work has no right to backfill receipt times."""
import json,re,sys,hashlib,subprocess,openpyxl,warnings
from pathlib import Path
from decimal import Decimal as D,ROUND_HALF_UP,ROUND_DOWN
from pypdf import PdfReader
raw,private,out=map(Path,sys.argv[1:4])
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_bytes())
assert sha(private/'venue.json')==read(out/'cross-venue.json')['cacheSha256']
tape=read(private/'venue.json')
days=tape['days'];quotes=tape['quotes']
def pairs(key):
 docs=read(out/(key+'.json'));result={}
 for x in docs:
  i=x['id'];p=raw/('ref'+str(i)+'.pdf');q=raw/('cn'+str(i)+'.pdf')
  if not q.exists():
   prior=read(Path(str(q)+'.meta'))
   assert i==1225566531 and prior['error']=='URLError' and prior['url']==x['copy']
   q=q.with_name('retry-'+q.name)
  assert sha(p)==x['sha256']==sha(q)
  assert x['firstPublicMinute'] is None
  for f in (p,q):assert read(Path(str(f)+'.meta'))['status']==200
  a=subprocess.check_output(['pdftotext','-layout',str(p),'-'])
  assert hashlib.sha256(a).hexdigest()==x['textHash']
  pages=[''.join(s.split()) for s in a.decode().split('\f') if s.strip()]
  second=[''.join(s.extract_text().split()) for s in PdfReader(p).pages]
  assert len(second)==len(pages)
  result[i]=(x,pages,second)
 return result
paper=pairs('ann-read')|pairs('ann-more')
back=raw/'previous.xlsx';bm=read(Path(str(back)+'.meta'))
assert bm['status']==200 and sha(back)==bm['sha256'] and 'txtBeginDate=2026-08-21&txtEndDate=2026-08-21' in bm['url']
with warnings.catch_warnings():
 warnings.simplefilter('ignore',UserWarning)
 wb=openpyxl.load_workbook(back,read_only=True,data_only=True)
 try:
  sheet=wb.active;sheet.reset_dimensions();head,*rr=sheet.values
  assert head[7]=='今收' and len(rr)==len(set(x[1] for x in rr)) and all(x[0]=='2026-08-21' for x in rr)
  close21={x[1]:int(D(x[7])*100) for x in rr if x[1] in ('300497','300824')}
 finally:wb.close()
examples=[]
def test(day,code,ids,event,cash=None):
 prev=days[days.index(day)-1] if day!=days[0] else '2026-08-21'
 ref=quotes[day][code][1];prior=quotes[prev][code][5] if day!=days[0] else close21[code]
 d='{}年{}月{}日'.format(*[int(x) for x in day.split('-')])
 source=[]
 for i in ids:
  x,first,second=paper[i]
  assert code in x['codes'] and x['publishedDateOnly']<day
  if cash is not None:
   terms=[d,{'300497':'每10股派发现金红利0.5元','300824':'0.0844873元','300185':'0.0049495元','002131':'每股现金红利为0.0048602元','300215':'每10股派发现金红利0.035000元人民币','000753':'每10股派0.05元人民币现金'}[code]]
  else:
   terms=['3.58元/股','771,283,579','1,260,242,916.00','1,245,824,307.63','210,040,486','561,243,093','3.41元/股']
   if i==1225722687:terms+=[d,'2026年12月11日','2026年12月10日']
  for term in terms:
   assert term in ''.join(first) and term in ''.join(second),(term,i)
  source.append(dict(id=i,pages=[j+1 for j,p in enumerate(first) if any(k in p for k in terms)]))
 if cash is None:
  assert prev=='2026-12-11' and not quotes[prev][code][7] and quotes['2026-12-10'][code][5]==prior==358
  assert quotes[day][code][7]>0
  reference=(D(prior)/100*771283579+1260242916+D('1245824307.63'))/(771283579+210040486+561243093)
  assert (D(1260242916)+D('1245824307.63'))/(210040486+561243093)<D(prior)/100
 else:
  reference=D(prior)/100-cash
 assert int(reference.quantize(D('0.01'),rounding=ROUND_HALF_UP)*100)==ref
 examples.append(dict(code=code,day=day,basis=event,previousCents=prior,computedCNY=str(reference),currentReferenceCents=ref,
    indicatedCashPerShareForPricing=str(cash) if cash else None,priceUnchanged=prior==ref,docs=source))
test('2026-12-14','000972',[1225722687,1225722688],'capital reserve in judicial restructuring, trading resumed')
assert (D('32912317.20')/6771778703*10).quantize(D('0.000001'),rounding=ROUND_DOWN)==D('0.048602')
test('2026-10-16','002131',[1225596845],'adjusted cash divided by total shares, exercise figure truncated as disclosed',D('0.0048602'))
test('2026-10-23','300215',[1225606149],'dividend per ten shares divided by ten',D('0.035000')/10)
test('2026-12-11','000753',[1225707054],'dividend per ten shares divided by ten',D('0.05')/10)
receipt=read(private/'memo60.json');assert set((d,c) for d,c,reason in receipt['anomalies'])==set((e['day'],e['code']) for e in examples)
test('2026-08-24','300497',[1225478276],'dividend per ten shares divided by ten, prior day from separate venue sheet',D('0.5')/10)
test('2026-08-24','300824',[1225476527],'price adjustment per total share, prior day from separate venue sheet',D('0.0844873'))
test('2026-09-22','300185',[1225566531],'price adjustment per total share',D('0.0049495'))
receipt=read(private/'memo.json');assert set((d,c) for d,c,reason in receipt['anomalies'])==set((e['day'],e['code']) for e in examples)
assert sum(e['priceUnchanged'] for e in examples)==4
assert len(examples)==7
(out/'venue-adjust.json').write_text(json.dumps(dict(previousDayReceipt={k:bm[k] for k in ('url','knownAt','sha256','bytes')},memo=sha(private/'memo.json'),
 mirrorTransportRetry=(dict(id=1225566531,reason='502 on initial mirror read, one later read paired') if (raw/'retry-cn1225566531.pdf').exists() else None),
 annMore=sha(out/'ann-more.json'),annRead=sha(out/'ann-read.json'),memo60=sha(private/'memo60.json'),late=True,firstKnownAtDecision=False,pairedExtractors=['poppler','pypdf'],note='Ex-date measurements only. Price calculation dividends and actual amounts received can differ.',cases=examples),indent=1,ensure_ascii=False)+'\n')
print([(r['code'],r['currentReferenceCents']) for r in examples])
