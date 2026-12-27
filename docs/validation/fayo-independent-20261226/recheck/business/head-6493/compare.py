"""Offline differential check. Pass a clean 649386b7 checkout. No browser, credentials or service."""
from pathlib import Path
import hashlib,json,subprocess,sys,re
assert __debug__
p=Path(__file__).resolve().parent
d=p.parent/'head-522f';repo=Path(sys.argv[1]).resolve()
def git(*args):return subprocess.check_output(['git','-C',str(repo),*args])
def H(b):return hashlib.sha256(b).hexdigest()
old='522f98cebfd7adff52c422fb73255dfe01823e55'
head='649386b78cd12f41f0698da6368d01a2973d6f23'
assert git('rev-parse','HEAD').decode().strip()==head
assert git('rev-parse','HEAD^').decode().strip()==old
changed=git('diff','--name-only',old,head).decode().splitlines()
assert len(changed)==11
html='V6_BO/public/nova/tianshu.html'
page=git('show',head+':'+html)
assert page==(repo/html).read_bytes()
hunks=git('diff','-U0',old,head,'--',html).decode().splitlines()
assert [int(re.search('\\+(\\d+)',l)[1])for l in hunks if l.startswith('@@ ')]==[2445,3295,3312]
assert all('radar' in l.lower() for l in hunks if l.startswith('+') and not l.startswith('+++'))
same=set()
for name in ['c37-owner','positions','stop-before']:
 j=json.loads((d/(name+'.json')).read_bytes())
 for f,sha in j['sources'].items():
  if f=='public/nova/tianshu.html':continue
  assert H((repo/'V6_BO'/f).read_bytes())==sha
  same.add(f)
raw='docs/validation/fayo-unified-20261226/proof/risk-radar/risk/'
assert git('show',old+':'+raw+'paper.json')==git('show',head+':'+raw+'simulated-views.json')
git('apply','--check',str(d/'declared-clock.patch'))
summary={}
for state in ['before','after']:
 original=json.loads((d/('fresh-'+state+'.json')).read_bytes())
 x=json.loads((p/('fresh-'+state+'.json')).read_bytes())
 if state=='before':assert x['tianshuSHA256']==H(page)
 assert [k for k in original if original[k]!=x[k]]==['sha','tianshuSHA256']
 assert x['sha']==head and x['reads']==15 and x['writes']==x['externalMessages']==0
 summary[state]=[r['visibleStop']for r in x['cases'][-3:]]
assert summary=={'before':[False]*3,'after':[True]*3}
print('649386b7: three radar-only UI hunks,',len(same),'other sources identical. Stop controls:',summary)
