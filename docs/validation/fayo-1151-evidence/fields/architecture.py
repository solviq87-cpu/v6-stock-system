"""REPORT01. Run at the Git root with Node 22, Chromium, Python Playwright
and the locked V6_WEB TypeScript. Requires 3e29ad446 history. In a fresh
loopback-only network namespace, pass a NEW outside directory. The original
12 read windows and 40 application entries are read directly from their files.
No remote inspector, provider, deployment, notification or production identity.
"""
from pair import *
import csv, hashlib, json, re
from pathlib import Path
ORIGINAL=ROOT.parent/'docs/validation/fayo-unified-20261226/proof/risk-radar/arch'
baseline=json.loads((ORIGINAL/'routes.json').read_text())
routes=[r['route'] for r in baseline['reads']]
def rows(key):
    with (ORIGINAL/(key+'.csv')).open(encoding='utf-8-sig') as f:return list(csv.DictReader(f))
def digest(file):
    return hashlib.sha256((ROOT/file).read_bytes()).hexdigest()
def locate(index,row):
    file=row['文件']
    name=row['实际函数']
    source=(ROOT/file).read_text()
    definition=r'^\s*(?:export\s+)?(?:(?:async\s+)?function\s+'+name+r'\s*|const\s+'+name+r'\s*=\s*)\((.*?)\)\s*(?:=>\s*)?\{'
    found=list(re.finditer(definition,source,re.M|re.S))
    assert len(found)==1,(file,name,len(found))
    signature=found[0]
    line=source.count('\n',0,signature.end())+1
    column=signature.end()-source.rfind('\n',0,signature.end())-1
    params=re.findall(r'[A-Za-z_$][A-Za-z0-9_$]*',signature.group(1))
    entry=row['证据入口']
    test=None if entry in routes else 'tests/'+(entry.removesuffix('.mjs')+'.test.mjs' if entry.endswith('.mjs') else entry+'.test.js')
    return dict(index=index,file=file,name=name,line=line,column=column,params=params,
        routeIndex=routes.index(entry) if test is None else None,test=test,
        layer=row['层'],digest=digest(file),changed=digest(file)!=row['SHA256'])
targets=[locate(i,r) for i,r in enumerate(rows('executions'))]
tests={r['测试']:r for r in rows('tests')}
assert len(routes)==12 and len(targets)==40 and len(tests)==35
assert all(t['test'] in tests or t['test'] is None for t in targets)
def baseline_files():
    old={}
    for file,expected in [
        *baseline['files'].items(),
        *[(r['文件'],r['SHA256']) for r in rows('executions')],
        *[(r['测试'],r['测试 SHA256']) for r in rows('tests')]]:
        assert old.setdefault(file,expected)==expected
    for file,expected in old.items():
        data=subprocess.check_output(['git','--no-replace-objects','show',
            baseline['sha']+':V6_BO/'+file],cwd=ROOT,env={**os.environ,'GIT_NO_LAZY_FETCH':'1'})
        assert hashlib.sha256(data).hexdigest()==expected,file
    return old

def launch_http(out,watch):
    from unittest.mock import patch
    original=subprocess.Popen
    config=out/'http.json'
    data=[t for t in targets if t['test'] is None]
    dispatch=next(t for t in data if t['name']=='dispatch')
    dispatch['everyRoute']=True
    handler=locate('router',{'文件':'server.js','实际函数':'handle','证据入口':routes[0],
                            '层':'11','SHA256':digest('server.js')})
    data.append({**handler,'everyRoute':True})
    config.write_text(json.dumps(dict(entries=data,routes=routes,out=str(out))))
    def launch(args,*rest,**kw):
        if args==['node','server.js']:
            args=['node','--require',str(watch),'server.js']
            kw['env']={**kw['env'],'FAYO_ARCH_PROBE':str(config)}
        return original(args,*rest,**kw)
    receipts=[]
    with patch.object(subprocess,'Popen',launch), pair() as (pc,phone,w,restart,retired):
        for t in data:
            assert hashlib.sha256((w/t['file']).read_bytes()).hexdigest()==t['digest']
        for page in (pc,phone):page.goto(base+'/manifest.json')
        for i,route in enumerate(routes):
            page=pc if i%2==0 else phone
            token=page.evaluate("localStorage.getItem('qd_device')")
            def call(key):
                return page.request.get(base+route,headers={'Origin':base,
                  'Authorization':'Bearer '+key,'X-Fayo-Local-Ordinal':str(i) if key==token else 'denied'},max_redirects=0)
            good=call(token)
            assert good.status==200,(route,good.status)
            body=good.json()
            bad=call(retired)
            denied=bad.json()
            assert bad.status in (401,403) and denied.get('locked') is True,(route,bad.status,list(denied))
            assert not set(denied)&{'items','result','signals','role','token','account','prices'}
            types={k:type(v).__name__ for k,v in body.items() if re.fullmatch(r'[A-Za-z][A-Za-z]+',k)}
            fields={k:v for k,v in body.items() if k in ('canTrade','trading','ok','verifiedLive',
                  'status','code','productionReady','overall','total','count','totalScanned','n')}
            receipt=dict(route=route,http=good.status,retired=bad.status,fields=fields,
                    itemCount=len(body['items']) if isinstance(body.get('items'),list) else None,types=types)
            result=body.get('result') or {}
            assert isinstance(result,dict)
            if i==0:
                assert body.get('canTrade') is False and body.get('trading') is False
            if i in (1,4,5,6,9,10,11):
                assert body.get('ok') is True and result.get('canTrade') is not True
            if i==2:
                assert not body.get('ok') and body.get('code')=='MARKET_INPUTS_INCOMPLETE' and body.get('items')==[]
            if i==3:
                assert body.get('ok') is False and body.get('status')=='not-ready'
            if i==5:
                assert result.get('status')=='not-yet-observed'
            if i==6:
                assert body.get('frame') is None
            if i==7:
                assert body.get('status')=='unavailable' and body.get('count') is None
                assert not body.get('coverage',{}).get('fullMarketCertified')
            if i==8:
                receipt['missingExposedAsData']=any(body.get(k) is not None for k in ('n','rate','rateZt','rulesUp3','rulesZt'))
            if i==11:
                assert result.get('productionReady') is not True
            receipts.append(receipt)
            with (out/'http-results.jsonl').open('a') as f:print(json.dumps(receipt),file=f)
    return receipts

def test_entries(out,watch,selected=None):
    observed=[]
    for test in sorted({t['test'] for t in targets if t['test']}):
        if selected is not None and test not in selected:continue
        original=tests[test]
        data=[t for t in targets if t['test']==test]
        config=out/(Path(test).name+'.json')
        config.write_text(json.dumps(dict(entries=data,routes=[],out=str(out))))
        file=out/(Path(test).name+'.tap')
        env=dict(PATH=os.environ['PATH'],HOME=str(out),TZ='Asia/Shanghai',FAYO_ARCH_PROBE=str(config))
        with file.open('wb') as f:
            run=subprocess.run(['node','--require',str(watch),test],cwd=ROOT,env=env,
                        stdout=f,stderr=subprocess.STDOUT,timeout=90)
        if test=='tests/phoenix-business-readouts.test.mjs':
            # This file has only top-level assertions. The parent Node --test
            # runtime lacks an inspector. Keep its TAP and direct entry traces
            # separate; both must succeed, and only the TAP contributes a count.
            assert run.returncode==0 and file.read_text().strip()=='phoenix-business-readouts ok'
            file=file.with_suffix('.native.tap')
            with file.open('wb') as f:
                run=subprocess.run(['node','--test',test],cwd=ROOT,env=env,
                       stdout=f,stderr=subprocess.STDOUT,timeout=30)
        text=file.read_text(errors='replace')
        counts={k:int(v) for k,v in re.findall(r'^# (pass|fail|cancelled|skipped|todo) (\d+)$',text,re.M)}
        result=dict(test=test,digest=digest(test),changed=digest(test)!=original['测试 SHA256'],
          outcome=run.returncode,counts=counts,logSha256=hashlib.sha256(file.read_bytes()).hexdigest())
        valid=run.returncode==0 and counts.get('pass',0)>=int(original['通过']) and all(
            counts.get(k)==0 for k in ('fail','cancelled','skipped','todo'))
        result['valid']=valid
        observed.append(result)
        with (out/'test-results.jsonl').open('a') as f:print(json.dumps(result),file=f)
        if not valid:print('Failed original path',test,counts,flush=True)
    return observed

def inspect_tree(out):
    # Use the very same parser, separate output and lockfile-pinned TypeScript.
    source=ROOT.parent/'scripts/fayo-source-audit.js'
    ts=Path(os.environ.get('FAYO_AUDIT_TYPESCRIPT',ROOT.parent/'V6_WEB/node_modules/typescript')).resolve()
    package=json.loads((ROOT.parent/'V6_WEB/package-lock.json').read_text())
    assert json.loads((ts/'package.json').read_text())['version']==package['packages']['node_modules/typescript']['version']
    script="""const [file,root,out,expectedSha,parser]=process.argv.slice(1);
      const result=require(file).audit({root,out,expectedSha,ts:require(parser)});
      console.log(JSON.stringify(result));"""
    data=json.loads(subprocess.check_output(['node','-e',script,str(source),str(ROOT.parent),
          str(out/'inventory'),sha,str(ts)],cwd=ROOT))
    assert data['commit']==sha
    return data

def collect(out,old,receipts,runs,scan):
    def events(name):
        return [json.loads(line) for line in (out/name).read_text().splitlines()]
    assert len(runs)==len({r['test'] for r in runs})==26
    assert {r['test'] for r in runs}=={t['test'] for t in targets if t['test']}
    assert all(r['digest']==digest(r['test']) for r in runs)
    actual=events('entries.jsonl')
    windows=events('windows.jsonl')
    assert sorted(x['ordinal'] for x in windows)==list(range(len(routes)))
    for key in ('router',next(t['index'] for t in targets if t['name']=='dispatch')):
        assert {x['routeIndex'] for x in actual if x['index']==key}==set(range(len(routes)))
    window_files={f for x in windows for f in x['files']}
    absent=[]
    for t in targets:
        calls=[r for r in actual if r['index']==t['index'] and r['routeIndex']==t['routeIndex']]
        if not calls:
            absent.append(t['file']+'#'+t['name'])
            continue
        for call in calls:
            first=call['stack'][0]
            assert first['file']==t['file'] and first['name']==t['name']
            if t['test']:
                assert any(x['file']==t['test'] for x in call['stack']+call['asyncFrames'])
            else:
                assert t['file'] in windows[t['routeIndex']]['files']
    # The windows include module initialization and background operations.
    # Only directly recorded stacks establish call relationships.
    source_set={f:digest(f) for f in sorted(window_files)}
    prior=set(baseline['files'])
    unobserved=sorted(prior-window_files)
    checks=dict(revision=sha,baseline=baseline['sha'],originalDigests=len(old),
       statement='isolated request windows and direct entry traces, no trading or delivery',
       layers=len({t['layer'] for t in targets}),originalEntries=len(targets),
       traced=len(targets)-len(absent),untraced=absent,
       httpPairs=len(receipts),retiredRefused=sum(r['retired'] in (401,403) for r in receipts),
       missingModelShownAsData=any(r.get('missingExposedAsData') for r in receipts),
       baselineWindowFiles=len(prior),currentWindowFiles=len(window_files),
       oldWindowFilesNotExecuted=unobserved,
       relatedTestFiles=len(runs),passed=sum(r['counts'].get('pass',0) for r in runs),
       failingPaths=[r['test'] for r in runs if not r['valid']],
       inheritedWithoutNewStack=[f for f in tests if f not in {r['test'] for r in runs}],
       tracked=scan['entries'],dependencyEdges=scan['dependencyEdges'],staticFailures=scan['hardFailures'],staticFindings=scan['staticFindingsNeedReview'])
    assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==sha
    (out/'checks.json').write_text(json.dumps(checks,indent=2))
    (out/'window-hashes.json').write_text(json.dumps(source_set))
    print(json.dumps(checks),flush=True)
    assert not (absent or unobserved or checks['missingModelShownAsData'] or
                checks['staticFailures'] or checks['failingPaths'])

if __name__=='__main__':
    assert [name for _,name in socket.if_nameindex()]==['lo']
    assert len(sys.argv)==2 and sys.flags.optimize==0
    output=Path(sys.argv[1]).resolve()
    assert not output.is_relative_to(ROOT.parent)
    os.umask(0o077)
    output.mkdir(mode=0o700)
    observer=Path(__file__).with_name('architecture-trace.cjs').resolve()
    verified=baseline_files()
    inventory=inspect_tree(output)
    api=launch_http(output,observer)
    results=test_entries(output,observer)
    collect(output,verified,api,results,inventory)
