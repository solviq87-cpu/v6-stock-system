#!/usr/bin/env python3
"""One-shot grouping of archived states and existing labels; no strategy calls."""
from pathlib import Path
import json, hashlib, statistics, sys
H=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def write(n,v):
 with (H/n).open('x',encoding='utf-8') as f: json.dump(v,f,ensure_ascii=False,indent=2,allow_nan=False);f.write('\n')
plan=json.loads((H/'repeated-pattern-window-plan.json').read_text())
assert sha(Path(__file__))==plan['toolSha256']
shapes={}; labels={}
for f in plan['inputs']:
 p=H/f['name'];assert sha(p)==f['sha256'];x=json.loads(p.read_text());assert len(x['rows'])==120
 for row in x['rows']:
  date=row['date'];prev=labels.setdefault(date,row['labels']);assert prev==row['labels']
  for c in row.get('candidates',row.get('patterns',[])):shapes.setdefault(c['id'],[]).append((date,c['status']))
assert len(shapes)==5 and len(labels)==120
out=[]
for sid,rows in shapes.items():
 starts=[];continued=[];boundary=[];previous=None
 for date,state in rows:
  if state=='pass':
   if previous=='pass':continued.append(date)
   else:
    starts.append(date)
    if previous in [None,'unknown']:boundary.append(date)
  previous=state
 groups=[]
 for kind,dates in [('episode-start',starts),('continuing',continued)]:
  for horizon in [1,3,5,10,20]:
   ls=[next(v for v in labels[d] if v['horizon']==horizon) for d in dates];vs=[v['priceChangePct'] for v in ls if v['state']=='available-price-change']
   assert all(v['priceChangePct'] is None for v in ls if v['state']!='available-price-change')
   counts={s:sum(v['state']==s for v in ls) for s in sorted(set(v['state'] for v in ls))}
   groups.append({'kind':kind,'horizon':horizon,'formationRows':len(dates),'labelStates':counts,'n':len(vs),'up':sum(v>0 for v in vs),'down':sum(v<0 for v in vs),'flat':sum(v==0 for v in vs),'meanPct':statistics.mean(vs) if vs else None,'medianPct':statistics.median(vs) if vs else None,'minPct':min(vs) if vs else None,'maxPct':max(vs) if vs else None})
 counts={s:sum(v==s for _,v in rows) for s in ['pass','fail','unknown']}
 assert counts['pass']==len(starts)+len(continued)
 out.append({'id':sid,'stateCounts':counts,'episodeStartDates':starts,'continuingDates':continued,'startAfterUnknownOrBeginning':boundary,'groups':groups})
write('repeated-pattern-window-result.json',{'schemaVersion':1,'classification':plan['classification'],'planSha256':sha(H/'repeated-pattern-window-plan.json'),'sourceFirstKnownAt':1796043917596,'bars':120,'labelsReused':600,'groups':50,'patterns':out,'formalRecommendationsEvaluated':0,'formalFourClasses':None,'notificationDelayEffect':None,'canTrade':False,'canNotify':False,'sourceCertified':False,'limitations':plan['limitations']})
print(json.dumps({'patterns':5,'groups':50,'labelsReused':600,'originalStrategyCalls':0,'originalPriceLabelRecomputations':0}))
