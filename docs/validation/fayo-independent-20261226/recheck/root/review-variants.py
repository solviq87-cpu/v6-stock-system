"""Offline tests on clean, explicitly separate 3e29ad44 copies. Only local read-model, research, and stubbed version probes.
python review-variants.py CHECKOUT RECHECK_DIR LOGS_DIR [--run] [--extra | --board | --topk]
--run requires a second, newly added, disposable git worktree in LOGS_DIR/tree. Source checkout stays untouched.
"""
from pathlib import Path
import hashlib,subprocess,os,sys,re,json,socket
C,D,L=(Path(z).resolve() for z in sys.argv[1:4])
P=L/'tree'
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def capture(*a):return subprocess.check_output(a,text=True).strip()
def git(tree,*a):return capture('git','-C',tree,*a)
anchor='3e29ad446a3b3f053d8090ed46a85015617723fe'
assert __debug__ and git(C,'rev-parse','HEAD')==anchor and not git(C,'status','--porcelain')
rec=list('tests/'+s for s in ('a-share-patterns.test.js','browser-contract-parity.test.js','dtl-version-regression-probe.test.js'))
rec+=['tests/wb'+s+'.test.mjs' for s in ('128-real-verification','129-factor-learning-verification','129-architecture-audit','129-baseline-p0-audit','129-closure-substance','129-intraday-consumers','129-strategy-pools')]
baseQ=(D/'root/review-52.txt').read_text().splitlines()
wideQ=(D/'root/review-62.txt').read_text().splitlines()
assert len(set(baseQ))==52 and len(set(wideQ))==62 and set(baseQ)<set(wideQ)
patches={'pattern':'strategy/pattern-exact.patch','action':'strategy/action-evidence.patch','dtl':'business/patches/dtl-scan-probe.patch',
 'queue':'market/fixes/13a-queue.diff','consumer':'market/fixes/13a-consumer.diff'}
trio=['pattern','action','dtl']
cases={t:(rec,[t] if t in patches else trio if t=='trio' else []) for t in ['base','pattern','action','dtl','trio']}
cases.update({'q-before':(baseQ,[]),'q-after':(baseQ,trio+['queue']),'exp-base':(wideQ,[]),'exp-patched':(wideQ,trio+['queue','consumer'])})
supplement='--extra' in sys.argv
board='--board' in sys.argv
topk='--topk' in sys.argv
assert sum((board,supplement,topk))<=1
if supplement:
 patches={'trend':'strategy/trend-exact.patch','limit':'business/patches/limit-reference.patch'}
 news=['tests/'+p.name for p in sorted((C/'V6_BO/tests').glob('c19-*.test.mjs'))]
 news+=['tests/news-evidence-'+n+'.test.js' for n in ('journal','association-replay','content-coverage','ui-privacy','http')]
 news+=['tests/news-current-projection.test.js','tests/issuer-card-lifecycle.test.mjs','tests/issuer-event-linkage.test.js','tests/issuer-public-facts.test.js']
 cases={'trend':(rec,['trend']),'limit':(rec,['limit']),'c19':(news,[])}
if board:
 patches={'identity':'market/fixes/302132.diff','consumers':'market/fixes/302132-consumers.diff'}
 cases={'board':(rec,['identity','consumers'])}
if topk:
 patches={'topk':'strategy/topk-freeze.patch'}
 cases={'topk-v3':(rec,['topk'])}
run='--run' in sys.argv
if run and supplement:assert {name for index,name in socket.if_nameindex()}=={'lo'},'run --extra with only loopback enabled'

node=capture('node','-p','process.version')
assert node=='v22.23.4'
if run:
 assert C!=P and P.is_relative_to(L) and git(P,'rev-parse','--show-toplevel')==str(P)
 assert git(P,'rev-parse','HEAD')==anchor and git(P,'branch','--show-current')==''
 (L/'tmp').mkdir(mode=0o700,exist_ok=True)
results={}
for label,(files,variant) in cases.items():
 target=L/(label+'.tap')
 for f in files:assert re.fullmatch(r'tests?/[a-zA-Z0-9._-]+\.test\.(?:js|mjs)',f) and (C/'V6_BO'/f).is_file()
 if run:
  assert not git(P,'status','--porcelain')
  assert not target.exists()
  active=[]
  try:
   for name in variant:
    file=D/patches[name]
    git(P,'apply','--check',file);git(P,'apply',file)
    active.append(file)
   with target.open('xb') as fp:
    res=subprocess.run(['node','--test','--test-concurrency='+('1' if files==rec else '2'),*files],
     cwd=P/'V6_BO',stdout=fp,stderr=subprocess.STDOUT,env=dict(PATH=os.environ['PATH'],HOME=str(L/'tmp'),LANG='C.UTF-8'),timeout=300)
   if label in ('exp-patched','trend','limit','board','topk-v3'):
    dest='inventory.json' if label=='exp-patched' else 'inventory-'+label.removesuffix('-v3')+'.json'
    subprocess.check_call(['node',D/'root/inventory.cjs',C,P,L/dest])
  finally:
   for file in active[::-1]:git(P,'apply','-R',file)
  assert not git(P,'status','--porcelain')
 s=target.read_text()
 counts={k:int(re.findall(r'^# '+k+r' (\d+)$',s,re.M)[-1]) for k in ('tests','pass','fail','cancelled','skipped','todo')}
 assert counts['pass']+counts['fail']==counts['tests'] and not sum(counts[k] for k in ('cancelled','skipped','todo'))
 if run:assert res.returncode==int(counts['fail']>0)
 index=[]
 for title,details in re.findall(r'^not ok (.+)\n([\s\S]*?)\n  \.\.\.',s,re.M):
  loc=re.search(r"location: '.*?/V6_BO/(tests?/[^']+)'",details)
  assert loc and loc[1].split(':')[0] in files
  index.append(dict(location=loc[1],case=title.partition(' - ')[2]))
 assert len(index)==counts['fail']
 results[label]=dict(files=len(files),patches=variant,totals=counts,failures=index,sha256=sha(target))
def failures(x):return {tuple(o.values()) for o in results[x]['failures']}
# The known failures are evidence, never marked green.
if topk:
 assert not failures('topk-v3')
elif board:
 assert len(failures('board'))==15
elif supplement:
 assert len(failures('trend'))==10 and not failures('limit') and not failures('c19')
else:
 assert failures('pattern').isdisjoint(failures('action'))
 assert failures('trio')==failures('pattern')|failures('action')
 assert failures('exp-patched')==failures('exp-base') and failures('q-before')<failures('q-after')
out=dict(sha=anchor,node=node,patches={x:{'file':n,'sha256':sha(D/n)} for x,n in patches.items()},focused=rec,
 extra='review-52.txt and review-62.txt are the exact consumer selections. Native and patched TAP results are separate and overlap. Prior and partial variants are preserved.',
 results=results)
if topk:out.update(extra='Only the rank-before-label change, from SHA256 93c49e2b. Earlier isolated drafts superseded.')
if board:out.update(extra='Only the two 302132 variants combined on a clean checkout. No queue or signal formula changes included.')
if supplement:out.update(news=news,extra='Each individual variant applied to a clean checkout. The C19 suite uses the original source and loopback only.')
(L/('review-topk.json' if topk else 'review-board.json' if board else 'review-extra.json' if supplement else 'review-variants.json')).write_text(json.dumps(out,ensure_ascii=False,indent=1)+'\n')
for label,r in results.items():print(label,r['files'],r['totals']['pass'],r['totals']['fail'])
