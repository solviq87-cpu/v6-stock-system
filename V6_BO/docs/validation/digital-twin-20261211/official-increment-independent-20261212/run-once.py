#!/usr/bin/env python3
"""Bounded independent check runner. Fresh output and one process, no retries."""
from pathlib import Path
import argparse,hashlib,json,os,resource,subprocess,sys,time,datetime
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[4];sha=lambda b:hashlib.sha256(b).hexdigest()
def limits():
 resource.setrlimit(resource.RLIMIT_CPU,(5,5));resource.setrlimit(resource.RLIMIT_AS,(256*1024*1024,256*1024*1024));resource.setrlimit(resource.RLIMIT_CORE,(0,0))
 os.sched_setaffinity(0,{min(os.sched_getaffinity(0))});os.nice(10)
def main():
 p=argparse.ArgumentParser();p.add_argument('--owner',type=Path,required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args();args.output.mkdir(mode=0o700,parents=True,exist_ok=False)
 plan=json.loads((HERE/'independent-plan.json').read_bytes());before={str(p.relative_to(ROOT)):sha(p.read_bytes()) for p in [HERE/'check.py',HERE/'run-once.py',HERE/'independent-plan.json',ROOT/'V6_BO/tests/helpers/deny-network-connect.py']}
 head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip();started=datetime.datetime.now(datetime.timezone.utc).isoformat();command=[sys.executable,'-I',str(ROOT/'V6_BO/tests/helpers/deny-network-connect.py'),sys.executable,'-I',str(HERE/'check.py'),'--owner',str(args.owner),'--output',str(args.output)]
 declaration={'sourceCommit':head,'startedAt':started,'command':command,'limits':{'wallSeconds':30,'cpuSeconds':5,'addressSpaceMiB':256,'RSSHardLimit':False,'coreBytes':0,'affinityCpus':1,'nice':10},'network':'original seccomp helper with ENETUNREACH loopback negative control before exec','retries':0,'old84Recomputed':False,'before':before}
 (args.output/'run-plan.json').write_text(json.dumps(declaration,indent=2)+'\n');env={k:os.environ[k] for k in ['PATH','LANG','LC_ALL','TZ'] if k in os.environ};env.update({'HOME':str(args.output),'TMPDIR':str(args.output)})
 start=time.monotonic();prior=resource.getrusage(resource.RUSAGE_CHILDREN)
 try:
  r=subprocess.run(command,cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=30,preexec_fn=limits);stdout,stderr,code,timed=r.stdout,r.stderr,r.returncode,False
 except subprocess.TimeoutExpired as e:stdout,stderr,code,timed=e.stdout or b'',e.stderr or b'',None,True
 usage=resource.getrusage(resource.RUSAGE_CHILDREN);(args.output/'stdout.raw').write_bytes(stdout);(args.output/'stderr.raw').write_bytes(stderr)
 after={n:sha((ROOT/n).read_bytes()) for n in before};receipt={'sourceCommit':head,'planSha256':sha((args.output/'run-plan.json').read_bytes()),'methodPlanSha256':sha((HERE/'independent-plan.json').read_bytes()),'exitCode':code,'timedOut':timed,'elapsedSeconds':time.monotonic()-start,'sourceUnchanged':after==before,'after':after,'stdoutSha256':sha(stdout),'stderrSha256':sha(stderr),'maxRssKiB':usage.ru_maxrss,'cpuUserSeconds':usage.ru_utime-prior.ru_utime,'cpuSystemSeconds':usage.ru_stime-prior.ru_stime,'runAttempts':1,'automaticRetries':0,'newAcquisitions':0}
 (args.output/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n');print(json.dumps(receipt))
 if code!=0 or timed or after!=before:raise SystemExit(1)
if __name__=='__main__':main()
