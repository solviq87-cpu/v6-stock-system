"""Verify the existing WB artifacts and nonempty single-operator probes; do not trigger CI."""
import hashlib,json,sys,csv
from pathlib import Path
raw=Path(__file__).resolve().parents[1]/'raw'
central,prior,latest=map(Path,sys.argv[1:4])
read=lambda p:json.loads(p.read_bytes())
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
stamp=lambda obj:hashlib.sha256(json.dumps(obj,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()
versions={v['sha'][:8]:v for v in read(raw/'versions.json')['versions']}
out=dict(scope='Existing 22-file WB evidence only. Never a complete or production CI claim. Browser fixtures use one artificial owner-width session each. Original negative outcomes, date limitations and empties retained.',observations=[],ci=[],additionalScope={})
for name in ['7e33433a','362a0802','b530f8bf','3e29ad44']:
 v=versions[name]
 for width in (390,1440):
  f=raw/name/('operator'+str(width)+'.json');x=read(f)
  assert x['sha']==v['sha'] and x['pageSHA']==v['files']['V6_BO/public/nova/tianshu.html']
  assert list(x['roles'])==['edit']
  d=x['roles']['edit'];assert d['width']==width and not d['clientErrors'] and not d['requestsPrevented']
  assert len(d['directory'])==40 and len({r['id'] for r in d['directory']})==40
  assert all(r['hasTarget'] and r['anchorValid'] for r in d['directory'])
  assert d['selection']=={'status':200,'code':'600519','bars':5}
  assert d['read']['C03']['code']=='NOT_READY' and d['read']['C03']['hasRows']==False
  assert len(d['errors'])==8 and all(not r['echo'] for r in d['errors'].values())
  clean={r['route']:(r['http'],r['fields']) for r in d['protocol']};assert len(clean)==5
  assert all(clean[r['route']]==(r['http'],r['fields']) for r in d['protocol'])
  assert all(status==200 for status,fields in clean.values())
  assert clean['/api/quant-picks'][1]=={'ok':False,'status':'unavailable','count':None,'totalScanned':0,'completeForScope':False}
  out['observations'].append(dict(version=name,width=width,receipt=sha(f),directoryItems=len(d['directory']),directoryHash=stamp(d['directory']),selection=d['selection'],liveRoutesObserved=len(clean),routeFieldHash=stamp(clean),cardsHash=stamp(d['read']),errorsHash=stamp(d['errors'])))
 f=central/('artifacts-'+name+'.json');a=read(f);assert a['head']==v['sha'] and a['tree']==v['tree']
 w=[x for x in a['artifacts'] if x['name']=='wb129-full-regression-evidence-'+v['sha']]
 assert len(w)==1;w=w[0];assert w['crc'] and w['tree']==v['tree'] and w['head']==v['sha']
 files=w['files'];assert len(files)==22
 for r in files.values():assert r['exit']==0 and not r['failed'] and r['tests']==r['pass']>0
 observed={k:sum(row[k] for row in files.values()) for k in ['tests','pass','fail','cancelled','skipped','todo']}
 assert observed==w['observed'] and observed['pass']==203
 out['ci'].append(dict(version=name,source=f.name,receiptsSHA256=sha(f),artifact=w['id'],archiveSHA256=w['sha256'],run=w['run'],files=len(files),totals=observed,apiGroups=files['V6_BO/tests/wb129-eight-api-groups.test.mjs']['pass'],strategyPools=files['V6_BO/tests/wb129-strategy-pools.test.mjs']['pass']))
out['comparison']={k:len({r[k] for r in out['observations']}) for k in ['directoryHash','routeFieldHash','cardsHash','errorsHash']}
htmls=[(p/'V6_BO/public/nova/tianshu.html').read_text().splitlines() for p in [prior,latest]]
matches=lambda lines:[s.strip() for s in lines if 'matches' in s and not '.matches' in s]
lines=matches(htmls[0]);assert lines==matches(htmls[1]);assert len(lines)>=15
def openItems(p):
 with (p/'docs/validation/fayo-unified-20261226/open.csv').open(encoding='utf-8-sig') as f:return {r['编号']:r for r in csv.DictReader(f)}
old,new=map(openItems,[prior,latest]);assert len(old)==len(new)==276
delta=[n for n in old if old[n]!=new[n]];assert delta==['FN082']
out['additionalScope']=dict(fromVersion='b530f8bf',toVersion='3e29ad44',openRowsChanged=delta,unalteredMatchLines=len(lines),matchLineDigest=stamp(lines),filesChanged=versions['3e29ad44']['changeSincePrior'])
print(json.dumps(out,ensure_ascii=False,indent=2))
