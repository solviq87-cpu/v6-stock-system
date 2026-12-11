#!/usr/bin/env python3
"""Read-only archive integrity, not another experiment execution."""
from pathlib import Path
import json,hashlib
h=Path(__file__).resolve().parent
p=json.loads((h/'repeated-pattern-window-publication.json').read_text())
for name,expected in p['files'].items():assert hashlib.sha256((h/name).read_bytes()).hexdigest()==expected,name
plan=json.loads((h/'repeated-pattern-window-plan.json').read_text())
for v in plan['inputs']:assert hashlib.sha256((h/v['name']).read_bytes()).hexdigest()==v['sha256']
r=json.loads((h/'repeated-pattern-window-result.json').read_text());i=json.loads((h/'repeated-pattern-window-independent.json').read_text());run=json.loads((h/'repeated-pattern-window-run-receipt.json').read_text())
assert i['groupsChecked']==r['groups']==50 and i['mismatchCount']==0
assert len(run['commands'])==2 and all(c['exitCode']==0 and not c['timeout'] for c in run['commands'])
assert r['formalRecommendationsEvaluated']==0 and r['canTrade'] is False and r['canNotify'] is False
print(json.dumps({'status':'saved-archive-integrity-only','files':len(p['files']),'groups':50,'newMarketOrStrategyRuns':0}))
