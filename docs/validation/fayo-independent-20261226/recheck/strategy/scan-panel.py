"""Independent integer reconstruction of all original research scanner states on the historical panel."""
from pathlib import Path
from collections import Counter,defaultdict
from hashlib import sha256
import os,sys,gzip,json
from pattern_math import calculate
if not __debug__:raise RuntimeError('Enable assertions')
D=Path(os.environ['FAYO_PRIVATE']);O=Path(sys.argv[1])
p=Path(sys.argv[2])if len(sys.argv)>2 else D/'panel.json.gz'
X=json.loads(gzip.decompress((D/'extended.json.gz').read_bytes()))
S=json.loads(gzip.decompress(p.read_bytes()))
keys=[s['ref'] for s in S['summary']['mapped']['scan']]
if len(sys.argv)>3:
 fixed=json.loads(gzip.decompress(Path(sys.argv[3]).read_bytes()))
 assert fixed['source']==sha256(p.read_bytes()).hexdigest() and len(fixed['scan'])==len(S['rows'])
 for r,new in zip(S['rows'],fixed['scan']):r['scan']=new
ids=defaultdict(Counter);cases=defaultdict(list);allCases=[];statuses=Counter()
for r in S['rows']:
 c=r['code'];d=r['day'];n=r['prefix'];bars=X['prices'][c];k=X['calendar'].index(d)
 assert n<=k+1
 q=bars[k+1-n:k+1]
 rows=[[c,'']+b for b in q]
 correct=calculate(rows) if n>=3 else dict.fromkeys(keys,None)
 assert list(correct)==keys
 for j,key in enumerate(keys):
  a=r['scan'][j];b={None:'?',True:'p',False:'f'}[correct[key]]
  statuses[a+b]+=1;ids[key][a+b]+=1
  if a!=b:
   z=dict(symbol=c,day=d,id=key,n=n,expected=b,actual=a,line=q[-1][-1])
   allCases.append(z)
   if len(cases[key])<3:cases[key].append(z)
summary=dict(inputSha256=sha256(p.read_bytes()).hexdigest(),symbols=S['summary']['symbols'],cells=sum(statuses.values()),mismatch=sum(n for pair,n in statuses.items()if pair[0]!=pair[1]),text='Each pair gives native then independent state. p matched, f checked non-match, ? unavailable.',status=statuses,patterns=ids,examples=cases)
name='scan-fixed' if len(sys.argv)>3 else 'scan-panel'
(D/(name+'-mismatches.json')).write_text(json.dumps(allCases,indent=2))
(O/(name+'.json')).write_text(json.dumps(summary,indent=2)+'\n')
print(summary['mismatch'],statuses,{k:v[0]for k,v in cases.items()})
