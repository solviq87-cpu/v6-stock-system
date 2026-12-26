"""Pin inherited and new checks to local copies of the original candidate trees."""
import csv,json,hashlib,subprocess,sys
from pathlib import Path
roots=[Path(i) for i in sys.argv[1:]]
assert len(roots)>=3
def git(root,*args):return subprocess.check_output(['git','-C',str(root),*args],text=True).strip()
def sha(file):return hashlib.sha256(file.read_bytes()).hexdigest()
def csvrows(file):return list(csv.DictReader(file.open(encoding='utf-8-sig')))
files=['V6_BO/'+p for p in ['server.js','src/core/paper-application-service.js','src/core/corporate-settlements.js','src/core/total-taskbook-closure-runtime.cjs','src/core/v6-matches-snapshot.js','src/core/paper-plan-notice-review.js','src/core/stock-observation-queue.js','src/core/stock-observation-store.js','src/core/paper-account-ledger.js','src/core/paper-transaction-coordinator.js','src/core/market-request-governor.js','src/core/risk-workbench.js','src/core/research-risk-center.js','src/core/daily-pick-review.js','src/core/news-evidence-journal.js','src/core/common-entry-risk.js','src/server/assistant-principal-identity.js','src/server/feishu-settings.js','public/nova/push-log-readout.mjs','public/nova/tianshu.html','src/core/quant-history-conditions.js','src/server/close-scan-runtime.js','src/core/close-market-scan.js','src/core/candidate-scan-coverage.js','src/strategy/universe-scanner.js','docs/validation/digital-twin-20261211/version-regression-probe.cjs','deploy/windows-host/safe-updater.js','src/core/wb129-learning-ledger.cjs','src/server/research-workspace-job.js','src/server/daily-pick-runtime.js','src/core/public-stock-history.js','src/research/public-history-fallback.js','src/core/research-calendar-source.js','src/core/pick-producer-freeze.js','src/core/account-safety-risk-evidence.js','src/core/account-equity-evidence.js','src/core/account-safety-state.js','public/nova/phoenix-card-readouts.mjs','public/sw.js']]
meta=roots[2]/'docs/validation/fayo-unified-20261226/owner-handoff'
handoff=csvrows(meta/'files.csv');assert len(handoff)==48
out=dict(scope='Tracked source equivalence and original scope only. Identity or delivery status cannot be inferred from matching files.',versions=[])
for i,root in enumerate(roots):
 rev=git(root,'rev-parse','HEAD')
 item=dict(sha=rev,tree=git(root,'rev-parse','HEAD^{tree}'),files={})
 for file in files:
  f=root/file
  assert git(root,'hash-object','--',file)==git(root,'rev-parse','HEAD:'+file)
  item['files'][file]=sha(f)
 if i:
  item['changeSincePrior']=[n for n,v in item['files'].items() if v!=out['versions'][-1]['files'][n]]
 if i>=1:
  changes=[]
  for h in handoff:
   p=root/h['原路径'];hashval=sha(p)
   if hashval!=h['SHA256']:changes.append(dict(path=h['原路径'],area=h['修改归属'],sha256=hashval))
  if i==1:assert not changes
  item['ownerManifest']=dict(checked=len(handoff),changed=changes,evidence='docs/validation/fayo-unified-20261226/owner-handoff/files.csv')
 v=root/'docs/validation'
 item['scopeFiles']={name:sha(v/name) for name in ('fayo-wb129-remaining-106-corrected-20261226.json','fayo-wb129-technical-174-batch-submission-20261226.md','fayo-muse-handoff-20261215/FAYO.xlsx','fayo-168-20261217/items.csv','fayo-unified-20261226/open.csv','fayo-unified-20261226/ids.csv')}
 out['versions'].append(item)
assert all(x['sha'].startswith(y) for x,y in zip(out['versions'],['40186199','7e33433a','362a0802']))
print(json.dumps(out,ensure_ascii=False,indent=2))
