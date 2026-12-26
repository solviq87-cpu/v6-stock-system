"""Convert private SZSE originals to exact integral units. Arguments: candidate, local CSV input, strategy, summary output, optional new private output folder."""
from pathlib import Path
import hashlib,datetime,json,sys,csv,gzip,base64
from decimal import Decimal
from collections import Counter
base,cache,study,out=map(Path,sys.argv[1:5])
work=Path(sys.argv[5]) if len(sys.argv)==6 else cache
assert __debug__ and len(sys.argv) in (5,6)
def dec(s,unit=100):
 try:v=Decimal(s.strip().replace(',','').rstrip('%'))*unit
 except ArithmeticError:return None
 assert v==int(v)
 return int(v)
def sha(buf):return hashlib.sha256(buf).hexdigest()
cal=json.loads((base/'V6_BO/config/research-calendar-2026.json').read_bytes())['sessions']
days=[r['date'] for r in cal if r['date']<='2026-12-25' and r['open']][-80:]
assert days[0]=='2026-08-28' and days[20]=='2026-09-28'
sources=[];invalid=Counter();quotes={d:{} for d in days};count=Counter()
for f in sorted(cache.glob('quotes2026*.csv')):
 m=json.loads((cache.parent/'raw'/(f.stem+'.xlsx.meta')).read_bytes())
 assert sha((cache.parent/'raw'/(f.stem+'.xlsx')).read_bytes())==m['sha256']
 sources.append({k:m[k] for k in ('url','sha256','knownAt')})
 for r in csv.DictReader(f.open()):
  d=r['交易日期'];s=r['证券代码']
  if d not in quotes:continue
  count[d]+=1
  if not s.startswith(('00','30')):continue
  assert len(s)==6 and s.isdigit() and s not in quotes[d],(s,d)
  vals=[dec(r[k]) for k in ('前收','开盘','最高','最低','今收','涨跌幅（%）')]+[dec(r['成交量(万股)'],10000)]
  quotes[d][s]=[r['证券简称'].replace(' ',''),*vals]
  if None in vals:invalid[d]+=1
print('dates',len(count),'missing',set(days)-set(count),flush=True)
assert len(count)==80
turn={};selected=json.loads((study/'selection-codes.json').read_bytes())['selection']
for code in selected:
 if code=='000009':
  src=json.loads(gzip.decompress((study.parent/'private'/'support-raw.json.gz').read_bytes()))[code]['sohu']
  raw=base64.b64decode(src['base64']);m=src['meta']
  m['knownAt']=datetime.datetime.fromtimestamp(m['retrievedAt']/1000,datetime.timezone.utc).isoformat()
 else:
  p=cache.parent/'raw'/(code+'.raw')
  if not p.exists():continue
  m=json.loads(p.with_suffix('.raw.meta').read_bytes());raw=p.read_bytes()
 assert sha(raw)==m['sha256'] and 'code=cn_'+code in m['url']
 sources.append({k:m[k] for k in ('url','sha256','knownAt')})
 records=json.loads(raw.decode('gb18030'))[0]['hq']
 turn[code]={}
 for row in records:
  day=row[0]
  if day not in quotes:continue
  q=quotes[day].get(code)
  if not q:continue
  same=[dec(row[k]) for k in (1,6,5,2)]==q[2:6]
  amount=dec(row[7]);tr=dec(row[9])
  valid=amount and q[7] and abs(q[7]-amount)<=300 and abs(q[7]-amount)*100<=min(q[7],amount)
  assert day not in turn[code]
  turn[code][day]=[same, bool(valid),tr]
print('turnover tables',len(turn))
data=dict(days=days,quotes=quotes,turn=turn)
file=work/'input.json'; assert not file.exists();file.write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False))
(out/'window-index.json').write_text(json.dumps(dict(sources=sources,sourceCount=count,inputSHA=sha(file.read_bytes()),incompletePriceVolume=invalid,turnoverSources=len(turn),plan=sha((out/'window-plan.md').read_bytes())),ensure_ascii=False,indent=1))
