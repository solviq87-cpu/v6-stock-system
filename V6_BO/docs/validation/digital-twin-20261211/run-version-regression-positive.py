#!/usr/bin/env python3
"""One ordinary persisted-golden verification; no capture, no mutations/retries."""
import argparse, hashlib, json, os, pathlib, runpy, subprocess, time
HERE=pathlib.Path(__file__).resolve().parent
shared=runpy.run_path(str(HERE/'run-version-regression-probe.py'))
ROOT=shared['ROOT']; digest=shared['digest'];now=shared['now']
def main():
 p=argparse.ArgumentParser();p.add_argument('--node',required=True);p.add_argument('--output',required=True);a=p.parse_args()
 out=pathlib.Path(a.output);out.mkdir(mode=0o700,parents=True,exist_ok=False)
 links=json.loads(subprocess.check_output(['ip','-j','link'],text=True));routes=json.loads(subprocess.check_output(['ip','-j','route'],text=True))
 if any(x['ifname']!='lo' for x in links) or routes:raise RuntimeError('requires fresh no-egress namespace')
 version=subprocess.check_output([a.node,'--version'],text=True).strip()
 if not version.startswith('v22.'):raise RuntimeError('declared run requires existing Node22')
 sources=shared['frozen_sources']();head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
 golden=HERE/'version-regression-normal-golden.json';golden_before=golden.read_bytes()
 plan={'schemaVersion':1,'declaredAt':now(),'sourceCommit':head,'sourceFiles':sources,'goldenSha256':digest(golden_before),'runnerSha256':digest(pathlib.Path(__file__).read_bytes()),'nodeVersion':version,'network':{'links':links,'routes':routes},'fault':'none','capture':False,'retries':0,'expectedTests':3,'budget':{'wallSeconds':30,'cpuSeconds':20,'v8OldSpaceMiB':256,'RSSHardLimit':False},'purpose':'ordinary original test entry with persisted JSON golden after comparison-only compatibility fix'}
 (out/'plan.json').write_text(json.dumps(plan,indent=2)+'\n')
 env={k:os.environ[k] for k in ['PATH','LANG','LC_ALL','TZ'] if k in os.environ};env.update({'HOME':str(out),'TMPDIR':str(out),'DTL_PROBE_RESULTS':str(out)})
 cmd=[a.node,'--max-old-space-size=256','--test','--test-concurrency=1','--test-reporter=tap',shared['TEST']];start=time.monotonic();at=now()
 try:
  r=subprocess.run(cmd,cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=30,preexec_fn=shared['limits']);stdout,stderr,code,timed=r.stdout,r.stderr,r.returncode,False
 except subprocess.TimeoutExpired as e:stdout,stderr,code,timed=e.stdout or b'',e.stderr or b'',None,True
 (out/'positive.tap').write_bytes(stdout);(out/'positive.stderr.log').write_bytes(stderr)
 ok=code==0 and shared['frozen_sources']()==sources and golden.read_bytes()==golden_before
 receipt={'planSha256':digest((out/'plan.json').read_bytes()),'command':['<existing-local-Node22>',*cmd[1:]],'startedAt':at,'finishedAt':now(),'elapsedSeconds':time.monotonic()-start,'exitCode':code,'timeout':timed,'expectedOutcome':ok,'stdoutSha256':digest(stdout),'stderrSha256':digest(stderr),'sourcesUnchanged':shared['frozen_sources']()==sources,'goldenUnchanged':golden.read_bytes()==golden_before,'marketAcquisitions':0,'realNotifications':0,'accountWrites':0}
 (out/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
 print(json.dumps(receipt))
 if not ok:raise RuntimeError('unexpected result preserved; no retry')
if __name__=='__main__':main()
