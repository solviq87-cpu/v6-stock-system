#!/usr/bin/env python3
"""Independent list slicing + Decimal check of already archived labels."""
from pathlib import Path
from decimal import Decimal,localcontext
import json,hashlib
H=Path(__file__).resolve().parent
plan=json.loads((H/'repeated-pattern-window-plan.json').read_text());result=json.loads((H/'repeated-pattern-window-result.json').read_text());ind={};labels={}
for source in plan['inputs']:
 raw=(H/source['name']).read_bytes();assert hashlib.sha256(raw).hexdigest()==source['sha256'];x=json.loads(raw)
 for row in x['rows']:
  labels[row['date']]=row['labels']
  for c in row.get('candidates',[])+row.get('patterns',[]):ind.setdefault(c['id'],[]).append((row['date'],c['status']))
diffs=[];checked=0
for p in result['patterns']:
 series=ind[p['id']];passidx={i for i,(_,s) in enumerate(series) if s=='pass'}
 first=sorted(i for i in passidx if i-1 not in passidx);following=sorted(passidx-set(first));unknown=[series[i][0] for i in first if i==0 or series[i-1][1]=='unknown']
 assert p['episodeStartDates']==[series[i][0] for i in first];assert p['continuingDates']==[series[i][0] for i in following];assert p['startAfterUnknownOrBeginning']==unknown
 for group in p['groups']:
  ids=first if group['kind']=='episode-start' else following
  ls=[l for i in ids for l in labels[series[i][0]] if l['horizon']==group['horizon']];vs=sorted(Decimal(str(l['priceChangePct'])) for l in ls if l['state']=='available-price-change');n=len(vs)
  expected={'formationRows':len(ids),'n':n,'up':sum(v>0 for v in vs),'down':sum(v<0 for v in vs),'flat':sum(v==0 for v in vs),'labelStates':{s:sum(l['state']==s for l in ls) for s in set(l['state'] for l in ls)}}
  with localcontext() as ctx:
   ctx.prec=50;expected.update(meanPct=sum(vs)/n if n else None,medianPct=(vs[n//2] if n%2 else (vs[n//2-1]+vs[n//2])/2) if n else None,minPct=vs[0] if n else None,maxPct=vs[-1] if n else None)
  for key,value in expected.items():
   got=group[key]
   if isinstance(value,Decimal):ok=got is not None and abs(Decimal(str(got))-value)<=Decimal('1e-10')
   else:ok=got==value
   if not ok:diffs.append({'id':p['id'],'kind':group['kind'],'horizon':group['horizon'],'field':key,'actual':got,'expected':str(value)})
  checked+=1
out={'groupsChecked':checked,'mismatchCount':len(diffs),'differences':diffs,'absoluteTolerancePercentagePoints':'1e-10','relativeTolerance':None,'sourceCertification':False,'marketCalculationsRepeated':0,'resultSha256':hashlib.sha256((H/'repeated-pattern-window-result.json').read_bytes()).hexdigest()}
with (H/'repeated-pattern-window-independent.json').open('x') as f:json.dump(out,f,ensure_ascii=False,indent=2);f.write('\n')
print(json.dumps(out));raise SystemExit(bool(diffs))
