"""Prepared DTL one-shot launcher, adapted from the existing failure-context runner.
No default execution. No provider, model, timer or production operation.
"""
from pathlib import Path
import argparse,hashlib,json,os,re,resource,signal,stat,subprocess,sys,time

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
MAX_FILE=2*1024*1024

def sha(p):
    h=hashlib.sha256()
    with p.open('rb') as f:
        for block in iter(lambda:f.read(1024*1024),b''):h.update(block)
    return h.hexdigest()

def emit(p,value):
    raw=(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
    assert len(raw)<=MAX_FILE,'receipt per-file budget'
    fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    try:
        with os.fdopen(fd,'wb',closefd=False) as f:f.write(raw);f.flush();os.fsync(fd)
    finally:os.close(fd)
    d=os.open(p.parent,os.O_RDONLY)
    try:os.fsync(d)
    finally:os.close(d)

def private_path(p,exists=True,reject_public=True):
    assert p.is_absolute(),'absolute path'
    if reject_public:assert not any(x.lower() in ['public','www','htdocs'] for x in p.parts),'private path'
    for x in [*reversed(p.parents),p]:
        try:s=x.lstat()
        except FileNotFoundError:
            assert not exists and x==p,'missing ancestor';continue
        assert not stat.S_ISLNK(s.st_mode),'symlink path'

def snapshot(p):
    rows=[];seen=set()
    for b in p['bindings']:
        r=Path(b['path']);assert not r.is_absolute() and '..' not in r.parts and str(r) not in seen,'binding identity'
        seen.add(str(r));assert 0<b['bytes']<=MAX_FILE and re.fullmatch('[a-f0-9]{64}',b['sha256']),'binding bounds'
        f=ROOT/r;private_path(f,reject_public=False);s=f.stat()
        assert stat.S_ISREG(s.st_mode) and s.st_size<=MAX_FILE,'regular source budget'
        actual={'path':str(r),'bytes':s.st_size,'sha256':sha(f)}
        actual['matches']=actual['bytes']==b['bytes'] and actual['sha256']==b['sha256'];rows.append(actual)
    node=Path(p['nodePath']);private_path(node)
    head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True,timeout=3).strip()
    dirty=subprocess.check_output(['git','status','--porcelain'],cwd=ROOT,text=True,timeout=3).strip()
    return {'bindings':rows,'nodeSha256':sha(node),'head':head,'clean':not dirty,
            'matches':all(x['matches'] for x in rows) and sha(node)==p['nodeSha256'] and not dirty}

def limits():
    resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    resource.setrlimit(resource.RLIMIT_FSIZE,(MAX_FILE,MAX_FILE))
    os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)

def verify_result(out,p,plan_sha):
    raw=(out/'stdout.raw').read_text(encoding='utf-8')
    counts={key:int(re.findall(r'^# '+key+r' (\d+)\s*$',raw,re.M)[-1]) for key in ['tests','pass','fail','cancelled','skipped','todo']}
    assert counts=={'tests':12,'pass':12,'fail':0,'cancelled':0,'skipped':0,'todo':0},'actual TAP totals'
    loaded=json.loads((out/'loaded-sources.json').read_text())
    assert loaded['planSha256']==plan_sha and loaded['nodeVersion'].startswith('v22.'),'runtime/plan identity'
    assert loaded['controlsExpected']==12 and loaded['fullQualifiedBacktestPositiveExecuted'] is False and loaded['fixtureMarkersRemoved'] is False
    bound={x['path']:(x['bytes'],x['sha256']) for x in p['bindings']};seen=set()
    for r in loaded['loadedSources']:
        assert r['path'] not in seen and bound.get(r['path'])==(r['bytes'],r['sha256']),'loaded source outside frozen corpus'
        seen.add(r['path'])
    for required in p['requiredLoadedSources']:assert required in seen,'missing actual loaded module: '+required
    return {'tap':counts,'actualLoadedSourceCount':len(seen),'allLoadedSourcesFrozen':True,
            'nodeVersion':loaded['nodeVersion'],'qualifiedRealInputs':0,'qualifiedBacktestPositiveExecuted':False,
            'canTrade':False,'canTrain':False,'releaseEligible':False}

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--execute',action='store_true');parser.add_argument('--review-approval',type=Path);a=parser.parse_args()
    if not a.execute or a.review_approval is None:parser.error('only prepared; exact root and independent approval required')
    planfile=HERE/'plan.json';plan_sha=sha(planfile);p=json.loads(planfile.read_text())
    assert p['maximumGroups']==1 and p['controlCount']==12 and p['status']=='prepared-not-executed-awaiting-exact-root-and-independent-review'
    private_path(a.review_approval);assert stat.S_IMODE(a.review_approval.stat().st_mode)==0o600
    approval=json.loads(a.review_approval.read_text())
    assert approval['approvedByRoot'] is True and approval['approvedByIndependentReviewer'] is True
    assert approval['planSha256']==plan_sha and approval['authorizedRunId']==p['runId'] and approval['maximumGroups']==1
    head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True,timeout=3).strip()
    assert approval['sourceExecutionHead']==head,'actual frozen execution HEAD required'
    subprocess.run(['git','merge-base','--is-ancestor',p['sourceBaseHead'],head],cwd=ROOT,check=True,timeout=3)
    os.umask(0o077);out=Path(p['privateOutput']);private_path(out,exists=False);out.mkdir(mode=0o700);(out/'tmp').mkdir(mode=0o700)
    emit(out/'execution-claim.json',{'runId':p['runId'],'planSha256':plan_sha,'actualExecutionHead':head,'attempts':1,'automaticRetries':0})
    for src,name in [(planfile,'plan.json'),(a.review_approval,'review.json')]:
        raw=src.read_bytes();assert len(raw)<=MAX_FILE
        fd=os.open(out/name,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        try:
            with os.fdopen(fd,'wb',closefd=False) as f:f.write(raw);f.flush();os.fsync(fd)
        finally:os.close(fd)
    node=Path(p['nodePath']);wrapper=ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
    cmd=[sys.executable,str(wrapper),str(node),'--max-old-space-size=128','--test-concurrency=1','--test-reporter=tap','--test',str(HERE/'controls.test.cjs')]
    env={'PATH':str(node.parent)+':/usr/bin:/bin','LANG':'C.UTF-8','LC_ALL':'C.UTF-8','TZ':'UTC','TMPDIR':str(out/'tmp'),
         'DTL_DATED_CONTROL_AUTHORIZED':'reviewed-once','DTL_DATED_CONTROL_OUTPUT':str(out/'loaded-sources.json'),'DTL_DATED_CONTROL_PLAN_SHA256':plan_sha}
    start=time.monotonic();timed=False;code=None;usage=None;error=None;proc=None;result=None;changed=[];before=None
    try:
        with (out/'stdout.raw').open('xb') as stdout,(out/'stderr.raw').open('xb') as stderr:
            before=snapshot(p);emit(out/'source-before.json',before);assert before['matches'] and before['head']==head,'pre-execution source/Node mismatch'
            proc=subprocess.Popen(cmd,cwd=ROOT,env=env,stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=limits)
            while True:
                pid,status,u=os.wait4(proc.pid,os.WNOHANG)
                if pid:usage=u;code=os.waitstatus_to_exitcode(status);proc.returncode=code;break
                if time.monotonic()-start>=15:
                    timed=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);code=os.waitstatus_to_exitcode(status);proc.returncode=code;break
                time.sleep(.01)
            stdout.flush();stderr.flush();os.fsync(stdout.fileno());os.fsync(stderr.fileno())
        if code==0:result=verify_result(out,p,plan_sha);emit(out/'result.json',result)
    except Exception as e:error={'name':type(e).__name__,'message':str(e)[:1000]}
    finally:
        if proc is not None:
            try:os.killpg(proc.pid,signal.SIGKILL)
            except ProcessLookupError:pass
        try:
            after=snapshot(p);emit(out/'source-after.json',after)
            changed=[x['path'] for x in after['bindings'] if not x['matches']]
            if after['nodeSha256']!=p['nodeSha256']:changed.append('installed-node')
            if after['head']!=head or not after['clean']:changed.append('git-head-or-working-tree')
            if sha(planfile)!=plan_sha:changed.append('plan.json')
        except Exception as e:changed.append(type(e).__name__+':'+str(e)[:160])
        effective=code if code not in [None,0] else (1 if error or timed or changed or result is None else 0)
        files=[{'name':f.name,'bytes':f.stat().st_size,'sha256':sha(f)} for f in sorted(out.iterdir()) if f.is_file()]
        emit(out/'receipt.json',{'schemaVersion':1,'runId':p['runId'],'approvedPlanSha256':plan_sha,'actualExecutionHead':head,
             'sourceBaseHead':p['sourceBaseHead'],'command':cmd,'environment':env,'businessExit':code,'effectiveExit':effective,
             'error':error,'timeout':timed,'sourceChanges':changed,'sourceUnchanged':not changed,'wholeSeconds':time.monotonic()-start,
             'rusage':None if usage is None else {'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},
             'rusageScope':'wait4 child/descendants after exit, not simultaneous full-host peak or production SLA',
             'attempts':1,'automaticRetries':0,'newMarketData':0,'modelsInvoked':0,'qualifiedBacktestPositiveExecuted':False,'files':files})
    print(json.dumps({'effectiveExit':effective,'receiptSha256':sha(out/'receipt.json'),'timeout':timed}));return effective

if __name__=='__main__':sys.exit(main())
