"""73 retained original IDs and 25 changed evidence notes. No network."""
from pathlib import Path
import hashlib,os,json,csv,sys,subprocess,collections,io
assert __debug__
D=Path(__file__).resolve().parent;B=D.parent
root=Path(sys.argv[1]).resolve()
old='649386b78cd12f41f0698da6368d01a2973d6f23'
mid='19739e0ab5c7fef6c40ec41002877c2fe1c30e89'
later='aa526144453b477752f72deb06c00f3418e3e3d7'
last='54040488e65584a4ce80c9a1e77ad3088028864d'
pin='897c017768298a331107ed202c4399db5ee67882'
def get(p):return json.loads(p.read_bytes())
def rows(p):return list(csv.DictReader(io.StringIO(p.read_text(encoding='utf-8-sig'))))
def H(b):return hashlib.sha256(b).hexdigest()
def h(p):return H(p.read_bytes())
def git(*args):
 return subprocess.check_output(['git','-C',root,*args],env=dict(PATH=os.environ['PATH'],GIT_NO_LAZY_FETCH='1',GIT_OPTIONAL_LOCKS='0'))
def blob(sha,path):return git('show',sha+':'+path)
assert git('rev-parse','HEAD').decode().strip()==pin
prior=rows(B/'continuity/rows.csv');current=rows(D/'rows.csv');delta=rows(D/'changes.csv')
ids=[x['id']for x in current]
assert len(ids)==len(set(ids))==73 and ids==[x['id']for x in prior]
assert all(v['decision']==u['decision']for u,v in zip(prior,current))
assert all(v['evidence'].strip() and v['next'].strip()for v in current)
assert delta==[v for u,v in zip(prior,current)if u!=v] and len(delta)==25
counts=collections.Counter(x['decision']for x in current)
assert counts=={'建议通过':16,'保留':57}
valid='docs/validation/fayo-unified-20261226/open.csv'
def select(sha):
 values=list(csv.reader(io.StringIO(blob(sha,valid).decode('utf-8-sig'))))
 out={r[0]:r for r in values if r and r[0]in ids}
 assert len(out)==73
 return out
a=select(old);b=select(pin);assert a==b
chains=[
 (old,['server.js','_release_api.js','src/server/owner-recovery.js','src/server/opportunity-radar.js','src/server/assistant-send-authority.js',
 'src/core/paper-application-service.js','src/core/corporate-settlements.js','src/core/trading-fees.js','src/core/paper-order-lifecycle.js',
 'src/core/daily-pick-review.js','src/core/radar-next-session-review.js','src/core/radar-strategy-cohort.js','src/core/v6-matches-snapshot.js',
 'public/nova/tianshu-session.mjs','public/nova/account-readout.mjs','public/nova/risk-position-evidence.mjs','public/nova/client.js']),
 (mid,['src/core/closing-pool-archive.js','src/core/close-review-evidence.js','src/core/pick-producer-freeze.js','src/core/pick-review-horizons.js','public/nova/market.js']),
 (later,['src/core/total-taskbook-closure-runtime.cjs','public/nova/muse-p1b-handler-complete.mjs','public/nova/tianshu.html',
  'src/core/radar-public-strategy-review.js','public/nova/radar-receipt-view.mjs','public/nova/radar-cohort-view.mjs']),
 (last,['src/core/wb129-research-evidence.cjs'])]
manifest={}
for sha,paths in chains:
 for rel in paths:
  p='V6_BO/'+rel
  orig=blob(sha,p);assert orig==blob(pin,p)==(root/p).read_bytes(),p
  manifest[p]=dict(fromSha=sha,sha256=H(orig))
owner=get(D/'owner.json');assert owner['pull']['sha']==owner['base']['base']==pin
assert owner['comments']['n']==owner['comments']['withBody']==23 and not owner['comments']['exact']
r=get(D/'radar.json');assert r['sha']==pin
for p,digest in r['original']['sources'].items(): assert h(root/'V6_BO'/p)==digest,p
assert r['original']['serviceConfirmed']==[False,True,True,True,True,False,False]
assert r['isolated']['serviceConfirmed']==r['original']['cardGreen']==[False,False,False,True,True,False,False]
assert len(r['original']['cachedAlignedThen'])==12 and r['original']['cachedAlignedNow']==['noRevisionTime']
assert len(r['original']['selected']['calls'])==9
checks=['continuity/rows.csv','head-1973/impact.json','head-aa52/weight.json','head-aa52/recovery.json',
 'head-aa52/late-list.json','head-aa52/boundaries.json','head-aa52/summary.json','settlement/fixed-http.json',
 'settlement/legacy-http.json','settlement/authority.json','settlement/manual-before.json','review-chain/chain.json',
 'review-1973/updates.csv','review-1973/lineage.json','review-1973/windows.json','review-extra/verify.json',
 'head-5404/stress.json','head-5404/readout.json','ev06/search.json','ev06/compare-base.json','ev06/cross-base.json',
 'ev06/compare-patch.json','ev06/cross-patch.json','rolling-897c/owner.json','rolling-897c/radar.json','rolling-897c/changes.csv',
 'rolling-897c/rows.csv','rolling-897c/origin.mjs','rolling-897c/radar.py','rolling-897c/revision-known.patch']
proof=dict(sha=pin,base=old,counts=dict(counts),updated=[r['id']for r in delta],statusChanges=0,formalDelta=0,
 originalRowHash=H(json.dumps(a,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()),sources=manifest,
 evidence={f:h(B/f)for f in checks})
if '--show' in sys.argv:print(json.dumps(proof,indent=2,ensure_ascii=False))
else:
 assert proof==get(D/'lineage.json')
 print('897c',len(ids),dict(counts),'updated',len(delta),'stable files',len(manifest),'proof files',len(checks))
