"""Use cents to re-evaluate both endpoints and separate exact-boundary examples (never add them to the numerator)."""
from pathlib import Path
import os,sys,json,re,hashlib
from collections import Counter
if not __debug__:raise RuntimeError('Assertions required')
O=Path(__file__).resolve().parent;C,D=map(Path,sys.argv[1:]);P=Path(os.environ['FAYO_PRIVATE'])/'relay'
sha=lambda b:hashlib.sha256(b).hexdigest();H=lambda f:sha(f.read_bytes());read=lambda f:json.loads(f.read_bytes())
old=read(D/'overnight.json');oldRows=read(C/'overnight.json');source=read(O/'inputs.json')
assert sha(json.dumps(oldRows,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode())==old['outcomesHash']==source['sourceIndex']['overnight']
q=read(C/'venue.json');memo=read(C/'memo.json')
assert H(C/'venue.json')==old['sources']['venue']and H(C/'memo.json')==old['sources']['notices']
dates=q['days'];panel=q['quotes'];m=q['master'];save=[];count=Counter();reasons=Counter()
def outcome(c,d):
 nm,p,o,h,l,z,chg,v=panel[d][c]
 assert p>0 and o>0 and v>0
 return dict(code=c,day=d,ref=p,open=o,warn=100*o<=97*p,severe=100*o<=95*p,eq3=100*o==97*p,eq5=100*o==95*p)
for e in oldRows:
 reasons[e['group']+'-'+e['status']]+=1
 if e['status']!='observed':continue
 c=e['symbol'];d=e['target'];a=outcome(c,d)
 assert int(a['warn'])==e['gap3']and int(a['severe'])==e['gap5'] and a['ref']==e['price']
 assert dates[dates.index(d)-1]==e['day'];save.append(dict(**a,kind=e['group']))
for key in ['sealed','broken']:
 a=[r for r in save if r['kind']==key]
 assert len(a)==old['totals'][key+'_observed']
 assert sum(r['warn']for r in a)==old['totals'][key+'_gap3']
 assert sum(r['severe']for r in a)==old['totals'][key+'_gap5']
out=dict(pin=source['pin'],inputs=H(O/'inputs.json'),basis='100*open<=97*prior and <=95*prior in integer cents. Target official reference must match T close. No fabricated auction claims.',events=len(oldRows),statuses=dict(reasons),groups={})
for k in ['sealed','broken']:
 rows=[r for r in save if r['kind']==k]
 out['groups'][k]=dict(n=len(rows),gap3=sum(r['warn']for r in rows),gap5=sum(r['severe']for r in rows),exact3=sum(r['eq3']for r in rows),exact5=sum(r['eq5']for r in rows))
assert len(save)==2344
added=[];qualifier=Counter()
for d in dates[-60:]:
 prev=dates[dates.index(d)-1]
 for c,row in panel[d].items():
  if c[:2]!='00'or c not in panel[prev] or not m.get(c)or not m[c][0] or m[c][0]>=dates[0]:continue
  nm,p,o,h,l,z,chg,v=row
  if nm.startswith(('N','C'))or re.match(r'^(?:S)?\*?ST|^(?:SST|PT)',nm,re.I)or'退'in nm:continue
  if not v or not p or not o or p!=panel[prev][c][5] or c in memo['events'].get(d,[])or c in memo['details'].get(d,{}).get('changed',[]):continue
  if h>(p*11+5)//10 or l<(p*9+5)//10:continue
  a=outcome(c,d);qualifier['eligible']+=1
  if a['eq3']or a['eq5']:
   added.append(dict(**a,kind='boundary-only'))
   qualifier['exact3'if a['eq3']else'exact5']+=1
assert all((r['code'],r['day'])not in {(v['code'],v['day'])for v in save}for r in added)
path=P/'threshold.json';path.write_text(json.dumps(save+added,separators=(',',':')))
out['examples']=dict(qualifier)
out['exactCases']=[dict(code=r['code'],day=r['day'],threshold=-3 if r['eq3']else-5)for r in added]
out['privateCases']=H(path);out['scope']='Exact price controls selected separately from a wider historical deep-market ordinary 00-name panel for scheduled days. No threshold case is used as a genuine time-eligible live price or as a forecast for the frozen sample.'
(O/'threshold.json').write_text(json.dumps(out,indent=2)+'\n')
print(out['groups'],out['examples'])
