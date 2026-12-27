"""Generate an aggregate evidence manifest, exclude prices, quote rows, code-level private inputs and credentials."""
from pathlib import Path
from hashlib import sha256
from datetime import datetime,timezone
import json,gzip,os,sys
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);O=Path(__file__).resolve().parent
load=lambda n:json.loads(gzip.decompress((D/(n+'.json.gz')).read_bytes()))
X=load('extended');A=load('exchange');R=load('sina-24');U=load('support-raw')
S=X['sources'];keys=['name','sha256','knownAt','url','bytes','total']
assert all(set(v)==set(keys)for v in S)
for item in A['inputs']:
 r=next(q for q in S if q['name']==item['name'])
 assert all(item[k]==r[k]for k in ['name','sha256','url','knownAt'])
def record(m):
 b=m['retrievedAt'];assert b>0
 return dict(m,utc=datetime.fromtimestamp(b/1000,timezone.utc).isoformat(timespec='milliseconds'))
items=[record(r['meta'])for r in R]
assert len(items)==24
for c,h in U.items():
 for name,r in h.items():
  items.append(record(r['meta'])|dict(symbol=c))
m=json.loads(Path(sys.argv[1]).read_bytes())
assert m['days']==84 and m['events']==sha256((D/'memo84.json').read_bytes()).hexdigest()
d=dict(sources=S,memo84={k:m[k]for k in ('first','last','days','events','receipts')},sinaAndControlSamples=items,
 privateAggregates={p.name:sha256(p.read_bytes()).hexdigest()for p in sorted(D.glob('*.json.gz'))if 'pilot'not in p.name},notes='All receipt times are actual late retrievals. SHA-256 supplied for immutable personal use. Keeping no original vendor bytes, proprietary price rows or raw inputs here. A repeat request can be revised or unavailable. Do not replace dates or original hashes with fresh receipts.')
(O/'receipts.json').write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n')
print(len(S),len(m['receipts']),len(items))
