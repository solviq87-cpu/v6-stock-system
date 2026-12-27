"""Read-only verifier. Run after ci.py and check-ci.py with their original metadata and locally authorized action ZIPs.
python verify-l4.py CI_JSON ZIP_DIRECTORY CHECKOUT
"""
from pathlib import Path
from collections import Counter
import hashlib,json,zipfile,io,re,sys,subprocess
from PIL import Image
def h(b):return hashlib.sha256(b).hexdigest()
def read(p):return json.loads(p.read_bytes())
meta,src,C=map(Path,sys.argv[1:])
q=read(meta);head=q['head'];base=q['base'];merge=q['provisionalMerge'];tree=q['commits'][head]['tree']
def git(*a):return subprocess.check_output(['git','-C',C,*a],text=True).strip()
assert __debug__ and git('rev-parse','HEAD')==head and git('rev-parse','HEAD^{tree}')==tree
assert q['commits'][merge]==dict(parents=[base,head],tree=tree)
ar=read(meta.parent/('artifacts-'+head[:8]+'.json'));assert ar['matchingTrees'] and ar['head']==head and ar['tree']==tree
proof={v['id']:v for v in ar['artifacts']}
def zfile(name):
 v,=[v for r in q['runs'] for v in r['artifacts'] if v['name']==name or name.endswith('-*') and v['name'].startswith(name[:-1])]
 prev=proof[v['id']];path=src/(str(v['id'])+'.zip')
 assert not v['expired'] and path.stat().st_size==prev['bytes']==v['size_in_bytes'] and prev['crc']
 k=hashlib.file_digest(path.open('rb'),'sha256').hexdigest()
 assert 'sha256:'+k==v['digest'] and k==prev['sha256']
 z=zipfile.ZipFile(path);assert len(set(z.namelist()))==prev['entries']
 return z,v
summary={'measuredAt':q['finishedAt'],'head':head,'base':base,'merge':merge,'tree':tree,'merged':q['merged'],'jobsByConclusion':dict(Counter(j['conclusion']for r in q['runs'] for j in r['jobs'])),'suite':{},'skipped':[]}
for r in q['runs']:
 for j in r['jobs']:
  if j['conclusion']!='success':summary['skipped'].append([r['id'],j['id'],j['name'],j['conclusion']])
  for s in j['steps']:
   if s['conclusion']!='success':summary['skipped'].append([r['id'],j['id'],s['name'],s['conclusion']])
has_failure=head=='aa526144453b477752f72deb06c00f3418e3e3d7'
assert len(q['runs'])==8
for r in q['runs']:
 assert r['conclusion']==('failure' if has_failure and r['id']==52063819297 else 'success')
summary['completeSuitesPassed']=not has_failure
zp,_=zfile('ci-impact-'+merge)
for phase,native in (('backend','V6 CI'),('browser','V6 UI Browser Geometry')):
 z,info=zfile('ci-'+phase+'-'+merge)
 yr,yrinfo=zfile('ci-result-'+phase+'-'+merge)
 name='report-'+phase+'.json'
 assert z.read(name)==yr.read(name)
 plan=json.loads(z.read('plan.json'))
 assert plan==json.loads(zp.read('plan.json'))
 report=json.loads(z.read(name));assert all(k in report and report[k]==v for k,v in plan.items())
 assert report['suite']==phase and report['level']=='L4' and report['validationPhase']=='acceptance'
 assert (report['sourceSha'],report['sourceTree'],report['baseSha'])==(merge,tree,base)
 if has_failure and phase=='backend':
  assert report['result']=='failure' and report['suiteReady'] is False
  tr=report['stepOutcomes']
  assert tr['sourcecheck']=='failure' and tr['smokecheck']==tr['offlineboot']=='skipped'
  failure=json.loads(z.read('full.tap.failure.json'))
  assert len(failure['failures'])==1
  failed=failure['failures'][0]
  assert failed['number']==6631 and failed['code']=='ERR_ASSERTION' and failed['location'].endswith('fayo-ledger-window-events.test.js:9:1')
  summary['suite'][phase]={'id':info['id'],'sameReport':yrinfo['id'],'runId':52063819297,'job':160983318869,'level':'L4','result':'failure','steps':tr,'failureHash':h(z.read('full.tap.failure.json'))}
  continue
 assert report['result']=='success' and report['suiteReady'] is True
 assert report['reused'] is False and json.loads(z.read('reuse-'+phase+'.json'))['reused'] is False
 assert report['deployAllowed'] is False and report['mergeAllowed'] is False and not report['excluded']
 assert set(report['stepOutcomes'].values())=={'success'}
 receipt=json.loads(z.read('cache-'+phase+'/receipt.json'));ident=json.loads(z.read('identity-'+phase+'.json'))
 # The runner writes its key before installing the optional browser parser. Bind both snapshots.
 end=receipt['identity']
 assert receipt['eventHeadSha']==head
 original={k:v for k,v in ident.items() if k!='environment'}
 assert original=={k:v for k,v in end.items() if k!='environment'}==dict(schemaVersion=1,repository='solviq87-cpu/v6-stock-system',sourceSha=merge,sourceTree=tree,baseSha=base,level='L4',clockSensitive=plan['clockSensitive'],phase='acceptance',suite=phase,policyHash=plan['policyHash'],lock=plan['dependencyLockHash'],config=plan['testConfigHash'],runnerHash=h((C/'scripts/ci/runner.cjs').read_bytes()))
 def packed(x):return h(json.dumps(x,ensure_ascii=False,separators=(',',':')).encode())
 pre,post=ident['environment'],end['environment']
 assert pre.keys()==post.keys()
 changes={k:[pre[k],post[k]] for k in pre if pre[k]!=post[k]}
 assert all(ident[k]==report[k] for k in ('sourceSha','baseSha','sourceTree','level','policyHash','suite'))
 run,=[r for r in q['runs'] if r['name']==native and int(receipt['runId'])==r['id'] and r['run_attempt']==int(receipt['attempt'])]
 job,=[j for j in run['jobs'] if int(receipt['jobId'])==j['id'] and j['name']==receipt['jobName']]
 assert receipt['result']==job['conclusion']=='success'
 entry=summary['suite'][phase]={'id':info['id'],'sameReport':yrinfo['id'],'body':h(z.read(name)),'runId':run['id'],'job':job['id'],'level':'L4','reused':False,'steps':report['stepOutcomes'],'mergeAllowed':False,'deployAllowed':False}
 entry.update(node=pre['node'],initialKey=packed(ident),receiptKey=packed(end),environmentChanges=changes)
 if changes:
  assert phase=='browser' and changes.keys()=={'bwrap','poppler'} and pre['bwrap']==pre['poppler']=='unavailable'
  names=[s['name'] for s in job['steps'] if s['conclusion']=='success']
  keys=['Compute exact browser evidence identity','Check original offline PDF parser runtime for native financial evidence','Check actual DOM rectangles and visual screenshots on 9 CSS viewports','Record browser selection, real results and field limitations']
  assert [a for a in names if a in keys]==keys
  flow=(C/'.github/workflows/v6-ui-browser.yml').read_text()
  assert 'install -y --no-install-recommends bubblewrap poppler-utils' in flow.split(keys[1])[1].split(keys[2])[0]
  extract=meta.parent/f'browser-log-{job["id"]}.txt'
  lines=extract.read_text().splitlines()
  assert lines==sorted(lines) and lines[0].split()[-1]=='FAYO_EVIDENCE_KEY='+packed(ident)
  for name,key,start in [('bubblewrap','bwrap','bubblewrap'),('poppler-utils','poppler','pdftotext version')]:
   match,=[line.split(' (')[1].split('-')[0] for line in lines if f'Setting up {name} (' in line]
   assert post[key].splitlines()[0]==start+' '+match
   assert any(line.endswith(' '+start+' '+match) for line in lines)
  entry.update(setupLog=extract.name,setupHash=h(extract.read_bytes()),reuseEligible=False)
 if phase=='backend':
  for test in ('Verify source and run tests','Isolated full-server HTTP startup smoke','Normal initialization and offline research with kernel-enforced egress denial'):
   assert any(s['name']==test and s['conclusion']=='success' for s in job['steps'])
  entry['note']='L4 step results. No test count inferred from empty targeted executions. Individual backend job console unavailable. Independent local test counts separate.'
  continue
 ex=json.loads(z.read('executions-browser.json'))
 assert ex==report['executions'] and len(ex)==len(set(e['log'] for e in ex))==len(set(tuple(e['args']) for e in ex))
 assert {e['log'] for e in ex}=={n for n in z.namelist() if n.endswith('.log')}
 logs={}
 for e in ex:
  k=re.fullmatch(r'browser-([0-9a-f]{12})[.]log',e['log'])[1]
  assert e['exitCode']==0 and e['durationMs']>0 and e['args'] and z.read(e['log']).strip()
  paths=[p for p in e['args'] if not p.startswith('--')]
  assert paths and all((p.startswith('scripts/') or p=='tests/helpers/stage4-research-layers-browser-check.cjs') and '..' not in Path(p).parts and (C/'V6_BO'/p).is_file() for p in paths)
  logs[k]=dict(entry=paths,exit=e['exitCode'],logBytes=len(z.read(e['log'])),logHash=h(z.read(e['log'])))
 entry.update(commands=len(logs),scripts=sum(len(r['entry']) for r in logs.values()),records=logs)
geometry,ginfo=zfile('v6-isolated-ui-geometry-*')
roots=Counter();types=Counter();width=Counter();img=Counter(); reports={}
for n in sorted(geometry.namelist()):
 refs=set(n.split('/'))&set(logs)
 if refs:
  assert len(refs)==1
  k=next(iter(refs))
 else:
  assert re.fullmatch('research36/research36-[0-9]+[.]png',n) and report['stepOutcomes']['research36']=='success'
  k='research36'
 roots[k]+=1
 b=geometry.read(n);t=Path(n).suffix;types[t]+=1
 if t=='.png':
  with Image.open(io.BytesIO(b)) as p:
   assert p.format=='PNG' and min(p.size)>0
   width[p.width]+=1; img[h(b)]+=1;p.verify()
 elif t=='.json':
  v=json.loads(b)
  if n.endswith('/unified-workspace-report.json'):reports['u']=v['report']
  elif n.endswith('/fayo-browser-report.json'):reports['f']=v
  elif n.endswith('/report.json') and 'scripts/ui-reference-browser-check.js' in logs[k]['entry']:reports['r']=v
 elif t=='.html':assert b.strip()
 else:raise ValueError(t)
rows=reports['u'];pages=sorted({r['page'] for r in rows});widths=sorted({r['width']for r in rows})
assert len(rows)==len({(r['page'],r['width'])for r in rows})==len(pages)*len(widths) and len(widths)==plan['layoutViewports']
assert all(not r[k] for k in ('duplicateIds','brokenLocalAnchors','errors','external') for r in rows)
assert reports['f']['geometryFailures']==[]
assert all(r['bodyWidth']==r['viewport'] for r in reports['r'])
summary['geometry']=dict(id=ginfo['id'],sha256=proof[ginfo['id']]['sha256'],verifiedTypes=types,distinctPng=len(img),pixelWidths=width,withArtifacts=sorted(roots),logsWithoutFiles=sorted(set(logs)-set(roots)),unified=dict(pages=pages,widths=widths,observations=len(rows),errors=0,duplicateIds=0,brokenLocalAnchors=0,external=0),fayoWidths=[d['width']for d in reports['f']['report']],fayoGeometryFailures=0,reference=[dict(label=r['label'],body=r['bodyWidth'],viewport=r['viewport'],outlyingBoxes=len(r['offenders']),farthestRight=max((x['right'] for x in r['offenders']),default=None))for r in reports['r']],scope='Isolated Chromium and CI fixtures. Reference layout boxes need separate clipping checks. PNG verification covers file structure and size, not visual acceptability.')
summary['selection']={}
for folder in ['tests','test']:
 files=sorted(str(f.relative_to(C)) for f in (C/'V6_BO'/folder).glob('*.test.*') if f.suffix in ('.js','.mjs'))
 summary['selection'][folder]=dict(count=len(files),nameDigest=h(('\n'.join(files)+'\n').encode()))
f=C/'V6_BO/scripts/run-full-regression.sh';text=f.read_text();assert '"tests/*.test.js" "tests/*.test.mjs"' in text and '"test/*.test.mjs"' not in text
summary['nativeRunner']=dict(sha256=h(f.read_bytes()),glob=['tests/*.test.js','tests/*.test.mjs'],additionalDirectory='test')
(meta.parent/('l4-'+head[:8]+'.json')).write_text(json.dumps(summary,indent=1,ensure_ascii=False)+'\n')
print(summary['jobsByConclusion'],entry['commands'],entry['scripts'],dict(types),len(img),len(rows),len(set(logs)-set(roots)))
