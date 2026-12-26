"""Five-day public OHLC close cross-check. Cache stays outside the audit."""
import hashlib,json,re,time
from decimal import Decimal as D,ROUND_HALF_UP
from pathlib import Path
from sys import argv
from szse import get
root=Path(argv[1]);web=Path(argv[2]);d=root/'docs/validation'
job='fayo-1151-browser/review-79330c88/relay/down.json'
source=json.loads((d/job).read_bytes())
rows=source['paths'][0]['rows'];assert len(rows)==66 and rows==source['paths'][1]['rows']
down={k for k in rows if k.startswith('6')};assert len(down)==34
previous=json.loads((web.parent/'private'/'venue.json').read_bytes())
radar=json.loads((d/'fayo-1149-radar-daily-roots.json').read_bytes())
assert len(radar['anchors'])==7
allcodes=down|set(radar['anchors'])|{'000837'}
tape={};sources=[]
requested=[]
initial=['600234','600376'];rest=sorted(allcodes-set(initial))
for ix,chunk in enumerate([initial]+[rest[i:i+8] for i in range(0,len(rest),8)]):
 query='https://q.stock.sohu.com/hisHq?code='+','.join('cn_'+c for c in chunk)+'&start=20261221&end=20261225&stat=1&order=D&period=d&rt=json'
 name='sohuProbe.json' if ix==0 else 'sohu'+str(ix)+'.json'
 file=web/name
 if not file.exists() and ix:time.sleep(3)
 h=get(web,name,query)
 assert h['status']==200,h.get('status')
 source=file.read_bytes();assert hashlib.sha256(source).hexdigest()==h['sha256']
 batch=json.loads(source.decode('gb18030'))
 for item in batch:
  c=item['code'].removeprefix('cn_');assert c in chunk and c not in tape and item['status']==0 and len(item['hq'])<=5
  daily={}
  for bar in item['hq']:
   date=bar[0];assert date not in daily
   assert '2026-12-21'<=date<='2026-12-25' and bar[4].endswith('%')
   o,close,change,pct,lo,hi=map(D,[bar[1],bar[2],bar[3],bar[4][:-1],bar[5],bar[6]])
   assert lo<=min(o,close)<=max(o,close)<=hi and close>0
   daily[date]=(close,pct,change)
  tape[c]=daily
 sources.append(h)
 assert {item['code'].removeprefix('cn_') for item in batch}==set(chunk),(ix,len(batch),len(chunk))
 requested.extend(chunk)
assert set(tape)==allcodes and len(requested)==len(allcodes)
checked=[];diff=[];pctAlt=[]
for code in sorted(down):
 text=rows[code];r=re.search(r'腾讯收盘 ([.\d]+) 元 · ([-.\d]+)%',text);assert r
 close,pct=map(D,r.groups());a,b,c=tape[code]['2026-12-25']
 pre=tape[code]['2026-12-24'][0]
 derived=((a/pre-1)*100).quantize(D('.01'),rounding=ROUND_HALF_UP)
 checked.append((code,str(a),str(b),str(derived)))
 if close!=a or pct!=b:diff.append(dict(code=code,closeDelta=str(a-close),pctPointDelta=str(b-pct)))
 if b!=derived or a-pre!=c:pctAlt.append(code)
anchors=[]
for code in sorted(radar['anchors']):
 series=tape[code]
 assert all('2026-12-'+str(day) in series for day in (22,23,24,25))
 anchors.append([code,[(day,str(values[0])) for day,values in sorted(series.items())]])
szse=[]
for code in ['000795','000796','000837']:
 bars=previous['securities'][code]['rows']
 szse.extend([(code,r['date'],D(str(r['close']))==tape[code][r['date']][0], D(str(r['publishedPct']))==tape[code][r['date']][1]) for r in bars])
def digest(obj):return hashlib.sha256(json.dumps(obj,ensure_ascii=False,separators=(',',':'),sort_keys=True).encode()).hexdigest()
out=dict(scope='Post-period public cross-check. Sohu is not an exchange or Tencent. No claims of adjustment basis, complete corporate history, true cause, executable fills, or a live signal archive.',input=job,sha256=hashlib.sha256((d/job).read_bytes()).hexdigest(),sources=sources,symbols=len(tape),dailyValues=sum(map(len,tape.values())),shanghaiDown=dict(denominator=len(down),paired=len(checked),agreed=len(checked)-len(diff),different=diff,priorCloseMismatches=pctAlt,comparisonDigest=digest(checked)),radar=dict(anchors=len(anchors),T1andT3CloseCoverage=len(anchors),idsWithOriginalPriceInRetainedRoot=1,comparisonDigest=digest(anchors)),shenzhenCross=dict(checks=len(szse),closeAgreement=sum(r[2] for r in szse),pctAgreement=sum(r[3] for r in szse),comparisonDigest=digest(szse)))
print(json.dumps(out,ensure_ascii=False,indent=2))
