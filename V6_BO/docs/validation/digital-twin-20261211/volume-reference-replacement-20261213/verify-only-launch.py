"""Single corrected independent verification of already saved primary bytes.
Does not execute the original primary, launcher, baseline or label computation.
"""
from pathlib import Path
import argparse,hashlib,json,os,resource,signal,stat,subprocess,sys,time
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[4]
def bounded(p,maximum):
 p=Path(p);s=p.lstat()
 if not stat.S_ISREG(s.st_mode) or s.st_size>maximum:raise ValueError('bounded regular file required')
 b=p.read_bytes()
 if len(b)>maximum:raise ValueError('file grew beyond bound')
 return b
def sha(p):return hashlib.sha256(bounded(p,16*1024*1024)).hexdigest()
def binary_sha(p):
 h=hashlib.sha256()
 with p.open('rb') as f:
  while True:
   b=f.read(1024*1024)
   if not b:break
   h.update(b)
 return h.hexdigest()
def put(p,x):
 with p.open('x') as f:json.dump(x,f,ensure_ascii=False,indent=2);f.write('\n')
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_AS,(256*1024*1024,256*1024*1024));resource.setrlimit(resource.RLIMIT_CORE,(0,0));resource.setrlimit(resource.RLIMIT_FSIZE,(8*1024*1024,8*1024*1024))
 os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)
def main():
 parser=argparse.ArgumentParser();parser.add_argument('--execute',action='store_true');parser.add_argument('--review-approval',type=Path);parser.add_argument('--original-run-dir',type=Path);parser.add_argument('--input-manifest',type=Path);parser.add_argument('--baseline-independent',type=Path);a=parser.parse_args()
 if not a.execute or None in (a.review_approval,a.original_run_dir,a.input_manifest,a.baseline_independent):parser.error('new exact verification-only approval required; no default execution')
 cp=HERE/'verification-only-plan.json';plan_sha=sha(cp);p=json.loads(bounded(cp,2*1024*1024));approval=json.loads(bounded(a.review_approval,1024*1024))
 assert approval['approvedByRoot'] is True and approval['approvedByIndependentReviewer'] is True and approval['maximumGroups']==1
 assert approval['planSha256']==plan_sha and approval['authorizedRunId']==p['runId']
 head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip();assert head==approval['sourceExecutionHead']
 assert not subprocess.check_output(['git','status','--porcelain'],cwd=ROOT,text=True).strip()
 subprocess.run(['git','merge-base','--is-ancestor',p['originalSourceHead'],head],cwd=ROOT,check=True)
 old_plan_path=HERE/'plan.json';assert sha(old_plan_path)==p['originalPlanSha256'];old=json.loads(bounded(old_plan_path,2*1024*1024))
 for x in old['sources']+old['tools']+p['newTools']:assert sha(ROOT/x['path'])==x['sha256'],x['path']
 originals=[a.original_run_dir/'result.json',a.original_run_dir/'receipt.json',a.original_run_dir/'independent.stderr.raw',a.input_manifest,a.baseline_independent,old_plan_path]
 for f,pin in zip(originals[:5],[p['originalPrimaryResult'],p['originalFailedGroupReceipt'],p['originalIndependentStderr'],old['inheritedInputManifest'],old['inheritedBaselineIndependent']]):
  b=bounded(f,8*1024*1024);assert len(b)==pin['bytes'] and hashlib.sha256(b).hexdigest()==pin['sha256']
 receipt=json.loads(bounded(originals[1],1024*1024));assert receipt['actualExecutionHead']==p['originalSourceHead'] and receipt['approvedPlanSha256']==p['originalPlanSha256']
 assert receipt['effectiveExit']==1 and receipt['runs'][0]['phase']=='primary' and receipt['runs'][0]['exit']==0 and receipt['runs'][1]['phase']=='independent' and receipt['runs'][1]['exit']==1
 assert receipt['sourceChanges']==[] and receipt['inputChanges']==[]
 manifest=json.loads(bounded(a.input_manifest,2*1024*1024));assert [c['symbol'] for c in manifest['cases']]==old['symbols']
 for pin,c in zip(old['inputs'],manifest['cases']):
  assert pin['symbol']==c['symbol']
  for role in ('input','labels','actualResult'):
   f=Path(c[role]['path']);b=bounded(f,2*1024*1024);assert c[role]['sha256']==pin[role]['sha256'] and len(b)==pin[role]['bytes'] and hashlib.sha256(b).hexdigest()==pin[role]['sha256'];originals.append(f)
 assert binary_sha(Path(sys.executable))==old['pythonSha256']
 before={str(f):sha(f) for f in originals};os.umask(0o077);out=Path(p['privateOutput']);out.mkdir(mode=0o700);(out/'tmp').mkdir(mode=0o700)
 for f,name in [(cp,'verification-only-plan.json'),(a.review_approval,'review.json'),(originals[0],'result.json')]:
  with (out/name).open('xb') as dest:dest.write(f.read_bytes())
 assert sha(out/'result.json')==p['originalPrimaryResult']['sha256']
 wrapper=ROOT/'V6_BO/tests/helpers/deny-network-connect.py';command=[sys.executable,str(wrapper),sys.executable,str(HERE/'verifier-v2.py'),str(a.input_manifest),str(out),p['originalPlanSha256']]
 env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','TMPDIR':str(out/'tmp'),'DTL48_REPLACEMENT_AUTHORIZED':'reviewed-once'}
 start=time.monotonic();proc=None;exitcode=None;usage=None;timed=False;error=None;source_changes=[];original_changes=[]
 try:
  with (out/'stdout.raw').open('xb') as stdout,(out/'stderr.raw').open('xb') as stderr:
   proc=subprocess.Popen(command,cwd=ROOT,env=env,stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=limits)
   while True:
    pid,status,u=os.wait4(proc.pid,os.WNOHANG)
    if pid:usage=u;exitcode=os.waitstatus_to_exitcode(status);proc.returncode=exitcode;break
    if time.monotonic()-start>=15:
     timed=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);exitcode=os.waitstatus_to_exitcode(status);proc.returncode=exitcode;break
    time.sleep(.01)
  if exitcode==0:assert json.loads(bounded(out/'independent.json',8*1024*1024))['status']=='verified'
 except Exception as e:error={'name':type(e).__name__,'message':str(e)}
 finally:
  if proc is not None:
   try:os.killpg(proc.pid,signal.SIGKILL)
   except ProcessLookupError:pass
  for x in old['sources']+old['tools']+p['newTools']:
   try:
    if sha(ROOT/x['path'])!=x['sha256']:source_changes.append(x['path'])
   except OSError:source_changes.append(x['path'])
  for f in originals:
   try:
    if sha(f)!=before[str(f)]:original_changes.append(str(f))
   except OSError:original_changes.append(str(f))
  for label,f,expected,binary in [('verification-only-plan.json',cp,plan_sha,False),('installed-python',Path(sys.executable),old['pythonSha256'],True),('copied-primary-result',out/'result.json',p['originalPrimaryResult']['sha256'],False)]:
   try:
    if (binary_sha(f) if binary else sha(f))!=expected:source_changes.append(label)
   except OSError:source_changes.append(label)
  effective=0 if exitcode==0 and not(timed or error or source_changes or original_changes) else 1
  files=[{'name':f.name,'bytes':f.stat().st_size,'sha256':sha(f)} for f in sorted(out.iterdir()) if f.is_file()]
  put(out/'receipt.json',{'schemaVersion':1,'classification':'verification-only-correction-not-primary-rerun','runId':p['runId'],'planSha256':plan_sha,'actualExecutionHead':head,'originalSourceHead':p['originalSourceHead'],'originalPlanSha256':p['originalPlanSha256'],'originalPrimaryResultSha256':p['originalPrimaryResult']['sha256'],'originalFailedGroupReceiptSha256':p['originalFailedGroupReceipt']['sha256'],'businessExit':exitcode,'effectiveExit':effective,'error':error,'timeout':timed,'wholeSeconds':time.monotonic()-start,'sourceChanges':source_changes,'originalChanges':original_changes,'attempts':1,'automaticRetries':0,'primaryRuns':0,'originalLauncherRuns':0,'baselineRuns':0,'newLabels':0,'marketRequests':0,'rusage':None if usage is None else {'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'rusageScope':'exited verifier child tree, not host peak or production SLA','files':files})
 print(json.dumps({'effectiveExit':effective,'receiptSha256':sha(out/'receipt.json')}));return effective
if __name__=='__main__':sys.exit(main())
