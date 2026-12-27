"""Offline comparison only. A code entry or a public URL is not a licence."""
from pathlib import Path
from collections import Counter
import csv,json,sys,hashlib
repo=Path(sys.argv[1]);dest=Path(sys.argv[2])
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
path=repo/'docs/validation/fayo-168-20261217/source-review.csv'
config=repo/'V6_BO/config/data-source-catalog.json'
registry=repo/'V6_BO/config/data-source-registry-2026.json'
full=json.loads(registry.read_bytes())
official={r['id']:r for r in full['sources']}
assert not any(full[k] for k in ('productionEntitlementGranted','autoEnableNewProviders','defaultCanTrade'))
items=list(csv.reader(path.open(encoding='utf-8-sig')))[1:]
cat={r['id']:r for r in json.loads(config.read_bytes())['sources']}
assert len(items)==len({r[0] for r in items})==126 and len(cat)==14
assert len(official)==len(full['sources'])==126
for row in items:
 x=official[row[0]]
 for key,i in [('market',1),('dataClass',2),('upstreamGroup',3),('access',4),('evidenceUrl',9)]:assert row[i]==x[key]
paths={}
cases={'eastmoney':'public-board.json public-context.json public-breadth.json focus.json','eastmoney-stock-flow':'public-context.json','tencent':'precision.json links.json opening-units.json units.json history.json focus.json','sina':'inherited.json#MD03','szse-fund':'etf.json','szse-calendar':'clock.json','sse-calendar':'clock.json','cninfo':'revised.json timed.json issuer.json'}
refs={}
with (dest/'catalog.csv').open('w',newline='') as f:
 w=csv.writer(f,lineterminator='\n')
 w.writerow('id market datatype upstream ledgerAccess stage staticEntry matchedPaths distinctGroupEntries configAccess inheritedEvidence currentEvidence'.split())
 for i,r in enumerate(items):
  files=r[7].split()
  for a in files:
   file=repo/a
   assert file.is_file() and file.resolve().is_relative_to(repo.resolve())
   paths[a]=sha(file)
  count=sum(p[3]==r[3] for p in items)
  if r[13].isdigit():assert count==int(r[13]),(r[0],r[13],count)
  cues=cases.get(r[0],'')
  for hint in cues.split():
   assert (dest/hint.split('#')[0]).is_file()
  w.writerow(r[:7]+[len(files),count,cat.get(r[0],{}).get('access',''),r[25],cues])
  if files:refs[r[0]]=files
summary=dict(ledgerSHA256=sha(path),registrySHA256=sha(registry),registryUniqueAndMatched=len(official),matchedNonKeyFields=['market','dataClass','upstreamGroup','access','evidenceUrl'],gates={k:full[k] for k in ('productionEntitlementGranted','autoEnableNewProviders','defaultCanTrade')},configSHA256=sha(config),rows=len(items),groups=len(set(r[3] for r in items)),access=Counter(r[4] for r in items),stage=Counter(r[5] for r in items),scope=Counter(r[1] for r in items),catalogEntries=len(cat),idIntersection=sorted(set(cat)&{r[0] for r in items}),files=len(paths),referencedEntries=len(refs),hashes=paths,byID=refs,note='Static source references checked at candidate. Different registries, route, upstream independence and private use rights evaluated separately. Public retrieval is not ongoing use approval. No private credential or paid service tested.')
(dest/'catalog.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(summary['access'],len(paths),len(refs))
