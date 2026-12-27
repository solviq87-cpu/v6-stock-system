"""Run the existing offline EV05 and linkage receipts at the successor commit without changing those tests or the prior receipts."""
from pathlib import Path
import sys,subprocess,json,tempfile,hashlib
assert __debug__
D=Path(__file__).resolve().parent
E=D.parent/'trigger';repo=Path(sys.argv[1]).resolve()
def git(*args):return subprocess.check_output(['git','-C',repo,*args])
previous='649386b78cd12f41f0698da6368d01a2973d6f23'
head='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
assert git('rev-parse','HEAD').decode().strip()==head
assert git('rev-parse','HEAD^').decode().strip()==previous
def sha(b):return hashlib.sha256(b).hexdigest()
def diff(item):return git('diff',previous,head,'--','V6_BO/'+item)
changed={x:sha(diff(x))for x in ['public/nova/tianshu.html','public/nova/takeover-04.mjs','src/research/auction-display.js','src/core/total-taskbook-closure-runtime.cjs']}
same=['server.js','holdings.js','public/nova/account-readout.mjs','public/nova/risk-position-evidence.mjs','public/nova/muse-p1b-handler-complete.mjs','public/nova/tianshu-session.mjs','public/nova/client.js','src/core/a-share-price-limit.js','src/core/paper-application-service.js','src/core/corporate-settlements.js','src/core/paper-order-lifecycle.js','src/core/trading-fees.js','src/core/forward-signal-observer.js','src/core/pick-review-horizons.js','src/core/daily-pick-review.js','src/core/research-calendar-source.js','src/core/research-curl-bytes.js','src/core/signal-evidence-chain.js']
for name in same:
 assert not diff(name),name
assert len(sys.argv)==4
results={'sha':head,'parent':previous,'scope':'Offline selective rerun on the successor. Original 6493 records preserved. Only the commit assertion literal is replaced in two disposable harness copies. No new supplier query, user data or authority.',
 'sameFiles':same,'changedPatchSHA256':changed}
with tempfile.TemporaryDirectory()as t:
 root=Path(t)/'trigger';root.mkdir()
 (root.parent/'head-522f').mkdir();(root.parent/'head-522f/offline.cjs').write_bytes((E.parent/'head-522f/offline.cjs').read_bytes())
 for label,filename in [('replay','replay.py'),('linkage','linkage.cjs')]:
  src=(E/filename).read_text();assert src.count(previous)==1
  p=root/filename;p.write_text(src.replace(previous,head))
  command=([sys.executable,'-B',p,repo,*sys.argv[2:]]if label=='replay'else ['node','--require',E.parent/'head-522f/offline.cjs',p,repo])
  b=subprocess.check_output(command);observed=json.loads(b)
  old=json.loads((E/(label+'.json')).read_text())
  delta=[k for k in old if old[k]!=observed[k]]
  assert observed['sha']==head and old['sha']==previous
  changedFields={'sha'}
  item={'source':sha(src.encode()),'oldReceipt':sha((E/(label+'.json')).read_bytes()),'freshReceipt':sha(b),'differentKeys':delta}
  if label=='replay':
   changedFields|={'recalculation','search'}
   for key in old['recalculation']:
    if key!='openingReaderSHA':assert observed['recalculation'][key]==old['recalculation'][key]
   assert observed['search']['mentions']==old['search']['mentions']
   assert not observed['search']['matchingBodyHashes']
   item.update(openingRecomputed=observed['recalculation']['openingAgrees'],reader=observed['recalculation']['openingReaderSHA'],
    filesCompared=observed['search']['files'],exactFullIDsSame=observed['links']==old['links'],bothPricesAndTotalsSame=old['priceChecks']==observed['priceChecks'],
    retainedOriginalMissing=observed['remaining']['missing'])
  else:
   item.update(totals=observed['totals'],covered=observed['liveLinkageProven'])
  assert set(delta)<=changedFields,delta
  results[label]=item
print(json.dumps(results,indent=2))
