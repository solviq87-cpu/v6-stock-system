"""Frozen preparation: no default execution, collection, model or service."""
from pathlib import Path
import argparse,hashlib,json,os,resource,signal,subprocess,sys,time
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[4]
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def emit(p,x):
 with p.open('x',encoding='utf-8') as f:json.dump(x,f,ensure_ascii=False,indent=2);f.write('\n')
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 resource.setrlimit(resource.RLIMIT_FSIZE,(2*1024*1024,2*1024*1024))
 os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)
def main():
 a=argparse.ArgumentParser();a.add_argument('--execute',action='store_true');a.add_argument('--review-approval',type=Path);z=a.parse_args()
 if not z.execute or z.review_approval is None:a.error('仅静态准备；须root与独审准确批准后才可运行一次新控制')
 planfile=HERE/'plan.json';plan_sha=sha(planfile);p=json.loads(planfile.read_text());approval=json.loads(z.review_approval.read_text())
 assert approval['approvedByRoot'] is True and approval['approvedByIndependentReviewer'] is True
 assert approval['planSha256']==plan_sha and approval['authorizedRunId']==p['runId'] and approval['maximumGroups']==1
 for x in p['bindings']:assert sha(ROOT/x['path'])==x['sha256'],x['path']
 node=Path(p['nodePath']);assert sha(node)==p['nodeSha256']
 head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
 assert approval['sourceExecutionHead']==head, '批准必须绑定尚未运行的实际冻结提交'
 subprocess.run(['git','merge-base','--is-ancestor',p['sourceBaseHead'],head],cwd=ROOT,check=True)
 os.umask(0o077);out=Path(p['privateOutput']);out.mkdir(mode=0o700);(out/'tmp').mkdir(mode=0o700)
 for src,name in [(planfile,'plan.json'),(z.review_approval,'review.json')]:
  with (out/name).open('xb') as f:f.write(src.read_bytes())
 wrapper=ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
 cmd=[sys.executable,str(wrapper),str(node),'--max-old-space-size=128',str(HERE/'controls.cjs'),str(out)]
 start=time.monotonic();timed=False;code=None;usage=None;error=None;proc=None
 try:
  with (out/'stdout.raw').open('xb') as stdout,(out/'stderr.raw').open('xb') as stderr:
   proc=subprocess.Popen(cmd,cwd=ROOT,env={'PATH':str(node.parent)+':/usr/bin:/bin','LANG':'C.UTF-8','TMPDIR':str(out/'tmp'),'DTL43_CONTEXT_AUTHORIZED':'reviewed-once'},stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=limits)
   while True:
    pid,status,u=os.wait4(proc.pid,os.WNOHANG)
    if pid:usage=u;code=os.waitstatus_to_exitcode(status);proc.returncode=code;break
    if time.monotonic()-start>=15:
     timed=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);code=os.waitstatus_to_exitcode(status);proc.returncode=code;break
    time.sleep(.01)
  if code==0:
   result=json.loads((out/'result.json').read_text());assert len(result['controls'])==3 and all(x['passed'] for x in result['controls'])
   bound={x['path']:x['sha256'] for x in p['bindings']}
   assert all(bound.get(x['path'])==x['sha256'] for x in result['loadedSources']), '实际加载代码不在冻结闭包或身份不符'
 except Exception as e:error={'name':type(e).__name__,'message':str(e)}
 finally:
  if proc is not None:
   try:os.killpg(proc.pid,signal.SIGKILL)
   except ProcessLookupError:pass
  changed=[]
  for x in p['bindings']:
   try:
    if sha(ROOT/x['path'])!=x['sha256']:changed.append(x['path'])
   except OSError:changed.append(x['path'])
  try:
   if sha(planfile)!=plan_sha:changed.append('plan.json')
   if sha(node)!=p['nodeSha256']:changed.append('installed-node')
  except OSError as e:changed.append(type(e).__name__)
  effective=code if code else (1 if error or timed or changed else 0)
  files=[{'name':f.name,'bytes':f.stat().st_size,'sha256':sha(f)} for f in sorted(out.iterdir()) if f.is_file()]
  emit(out/'receipt.json',{'schemaVersion':1,'runId':p['runId'],'approvedPlanSha256':plan_sha,'actualExecutionHead':head,'sourceBaseHead':p['sourceBaseHead'],'command':cmd,
   'businessExit':code,'effectiveExit':effective,'error':error,'timeout':timed,'sourceChanges':changed,'sourceUnchanged':not changed,'wholeSeconds':time.monotonic()-start,
   'rusage':None if usage is None else {'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},'rusageScope':'wait4 exact child/descendants after exit, not simultaneous peak or production SLA',
   'attempts':1,'automaticRetries':0,'newMarketData':0,'modelsInvoked':0,'files':files})
 print(json.dumps({'effectiveExit':effective,'receiptSha256':sha(out/'receipt.json'),'timeout':timed}));return effective
if __name__=='__main__':sys.exit(main())
