"""Explicitly approved single new-variant + independent group; no default run."""
from pathlib import Path
import argparse,hashlib,json,os,resource,signal,stat,subprocess,sys,time
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[4]
def raw(p,maximum):
 p=Path(p);s=p.lstat()
 if not stat.S_ISREG(s.st_mode) or s.st_size>maximum:raise ValueError('not a bounded regular file')
 b=p.read_bytes()
 if len(b)>maximum:raise ValueError('file grew over bound')
 return b
def sha(p):return hashlib.sha256(raw(p,16*1024*1024)).hexdigest()
def put(p,d):
 with p.open('x') as f:json.dump(d,f,ensure_ascii=False,indent=2);f.write('\n')
def limits(python=False):
 resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(8*1024*1024,8*1024*1024))
 if python:resource.setrlimit(resource.RLIMIT_AS,(256*1024*1024,256*1024*1024))
 os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)
def main():
 ap=argparse.ArgumentParser();ap.add_argument('--execute',action='store_true');ap.add_argument('--review-approval',type=Path);ap.add_argument('--input-manifest',type=Path);ap.add_argument('--baseline-independent',type=Path);a=ap.parse_args()
 if not a.execute or None in (a.review_approval,a.input_manifest,a.baseline_independent):ap.error('static preparation only; requires exact separate approval and existing frozen input roles')
 planpath=HERE/'plan.json';plan_sha=sha(planpath);p=json.loads(raw(planpath,2*1024*1024));approved=json.loads(raw(a.review_approval,1024*1024))
 assert approved['approvedByRoot'] is True and approved['approvedByIndependentReviewer'] is True and approved['maximumGroups']==1
 assert approved['planSha256']==plan_sha and approved['authorizedRunId']==p['runId']
 head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip();assert approved['sourceExecutionHead']==head
 assert not subprocess.check_output(['git','status','--porcelain'],cwd=ROOT,text=True).strip(),'freeze exact clean execution source first'
 subprocess.run(['git','merge-base','--is-ancestor',p['sourceBaseHead'],head],cwd=ROOT,check=True)
 for f in p['sources']+p['tools']:assert sha(ROOT/f['path'])==f['sha256'],f['path']
 assert sha(a.input_manifest)==p['inheritedInputManifest']['sha256'];assert sha(a.baseline_independent)==p['inheritedBaselineIndependent']['sha256']
 mf=json.loads(raw(a.input_manifest,2*1024*1024));inputs=[a.input_manifest,a.baseline_independent]
 for pin,c in zip(p['inputs'],mf['cases']):
  assert pin['symbol']==c['symbol']
  for role in ('input','labels','actualResult'):
   f=Path(c[role]['path']);assert f.is_absolute();assert c[role]['sha256']==pin[role]['sha256'];b=raw(f,2*1024*1024);assert len(b)==pin[role]['bytes'] and hashlib.sha256(b).hexdigest()==pin[role]['sha256'];inputs.append(f)
 node=Path(p['nodePath']);assert sha_binary(node)==p['nodeSha256'];assert sha_binary(Path(sys.executable))==p['pythonSha256']
 before={str(f):sha(f) for f in inputs};os.umask(0o077);out=Path(p['privateOutput']);out.mkdir(mode=0o700);(out/'tmp').mkdir(mode=0o700)
 for src,name in [(planpath,'plan.json'),(a.review_approval,'review.json')]:
  with (out/name).open('xb') as f:f.write(src.read_bytes())
 env={'PATH':str(node.parent)+':/usr/bin:/bin','LANG':'C.UTF-8','TMPDIR':str(out/'tmp'),'DTL48_REPLACEMENT_AUTHORIZED':'reviewed-once'}
 wrapper=ROOT/'V6_BO/tests/helpers/deny-network-connect.py';start=time.monotonic();runs=[];error=None;source_changes=[];input_changes=[]
 commands=[('primary',[sys.executable,str(wrapper),str(node),'--max-old-space-size=128',str(HERE/'study.cjs'),str(a.input_manifest),str(a.baseline_independent),str(out),plan_sha],False),('independent',[sys.executable,str(wrapper),sys.executable,str(HERE/'verify.py'),str(a.input_manifest),str(out),plan_sha],True)]
 try:
  for phase,cmd,is_python in commands:
   proc=None;code=None;usage=None;timed=False
   try:
    with (out/(phase+'.stdout.raw')).open('xb') as stdout,(out/(phase+'.stderr.raw')).open('xb') as stderr:
     proc=subprocess.Popen(cmd,cwd=ROOT,env=env,stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=lambda:limits(is_python))
     while True:
      pid,status,u=os.wait4(proc.pid,os.WNOHANG)
      if pid:usage=u;code=os.waitstatus_to_exitcode(status);proc.returncode=code;break
      if time.monotonic()-start>=15:
       timed=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);code=os.waitstatus_to_exitcode(status);proc.returncode=code;break
      time.sleep(.01)
   finally:
    if proc is not None:
     try:os.killpg(proc.pid,signal.SIGKILL)
     except ProcessLookupError:pass
   runs.append({'phase':phase,'exit':code,'timedOut':timed,'rusage':None if usage is None else {'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime}})
   if code!=0 or timed:break
  if len(runs)==2 and all(r['exit']==0 for r in runs):
   result=json.loads(raw(out/'result.json',8*1024*1024));bound={x['path']:x['sha256'] for x in p['sources']+p['tools']};assert all(bound.get(x['path'])==x['sha256'] for x in result['sourceLoadedFiles'])
   independent=json.loads(raw(out/'independent.json',8*1024*1024));assert independent['status']=='verified'
 except Exception as e:error={'name':type(e).__name__,'message':str(e)}
 finally:
  for f in p['sources']+p['tools']:
   try:
    if sha(ROOT/f['path'])!=f['sha256']:source_changes.append(f['path'])
   except OSError:source_changes.append(f['path'])
  for f in inputs:
   try:
    if sha(f)!=before[str(f)]:input_changes.append(str(f))
   except OSError:input_changes.append(str(f))
  for label,f,expected,binary in [('plan.json',planpath,plan_sha,False),('installed-node',node,p['nodeSha256'],True),('installed-python',Path(sys.executable),p['pythonSha256'],True)]:
   try:
    if (sha_binary(f) if binary else sha(f))!=expected:source_changes.append(label)
   except OSError:source_changes.append(label)
  effective=0 if len(runs)==2 and all(r['exit']==0 and not r['timedOut'] for r in runs) and not(error or source_changes or input_changes) else 1
  files=[{'name':f.name,'bytes':f.stat().st_size,'sha256':sha(f)} for f in sorted(out.iterdir()) if f.is_file()]
  put(out/'receipt.json',{'schemaVersion':1,'runId':p['runId'],'approvedPlanSha256':plan_sha,'actualExecutionHead':head,'sourceBaseHead':p['sourceBaseHead'],'runs':runs,'effectiveExit':effective,'error':error,'sourceChanges':source_changes,'inputChanges':input_changes,'wholeSeconds':time.monotonic()-start,'attempts':1,'automaticRetries':0,'old600000Calls':0,'baselinePredicatesRecomputed':0,'newPriceLabels':0,'marketRequests':0,'files':files,'rusageScope':'per exited child tree, not host peak or production SLA'})
 print(json.dumps({'effectiveExit':effective,'receiptSha256':sha(out/'receipt.json')}));return effective
def sha_binary(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  while True:
   b=f.read(1024*1024)
   if not b:break
   h.update(b)
 return h.hexdigest()
if __name__=='__main__':sys.exit(main())
