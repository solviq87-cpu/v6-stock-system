#!/usr/bin/env python3
"""One bounded DTL72/74 group. Never retry or bless a failed business result."""
import argparse, datetime, hashlib, json, os, pathlib, resource, subprocess, time

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[3]
TEST = 'V6_BO/tests/dtl-version-regression-probe.test.js'
def digest(b):
    return hashlib.sha256(b).hexdigest()
def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()
def frozen_sources():
    listed = subprocess.check_output(['git','ls-files','-z','V6_BO/src','V6_BO/strategies','V6_BO/config'], cwd=ROOT).split(b'\0')
    names = {p.decode() for p in listed if p}
    names.update(['V6_BO/myrules.js','V6_BO/analysis.js','V6_BO/bazi.js','V6_BO/feishuq.js',TEST,
        str(HERE.relative_to(ROOT) / 'version-regression-probe.cjs'),
        str(HERE.relative_to(ROOT) / 'version-regression-inputs.json.gz'),
        str(HERE.relative_to(ROOT) / 'scan-pressure.cjs'),
        str(HERE.relative_to(ROOT) / 'native-positive-pressure-fixed-plan.json')])
    return [{'path':p,'sha256':digest((ROOT/p).read_bytes())} for p in sorted(names)]
def limits():
    resource.setrlimit(resource.RLIMIT_CPU,(20,20))
    resource.setrlimit(resource.RLIMIT_CORE,(0,0))
def main():
    p=argparse.ArgumentParser();p.add_argument('--node',required=True);p.add_argument('--output',required=True);a=p.parse_args()
    out=pathlib.Path(a.output);out.mkdir(mode=0o700,parents=True,exist_ok=False)
    links=json.loads(subprocess.check_output(['ip','-j','link'],text=True));routes=json.loads(subprocess.check_output(['ip','-j','route'],text=True))
    if any(x['ifname']!='lo' for x in links) or routes:raise RuntimeError('must use fresh no-egress network namespace')
    version=subprocess.check_output([a.node,'--version'],text=True).strip()
    if not version.startswith('v22.'):raise RuntimeError('this declared run requires existing Node22')
    source=frozen_sources();head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
    golden=HERE/'version-regression-normal-golden.json';capture=not golden.exists()
    plan={'schemaVersion':1,'declaredAt':now(),'sourceCommit':head,'nodeVersion':version,'network':{'links':links,'routes':routes},
      'budget':{'wholeGroupSeconds':30,'v8OldSpaceMiBPerNode':256,'cpuSecondsPerNode':20,'NPerCase':100,'coreBytes':0},
      'sourceFiles':source,'normalExpectedBeforeRun':{'total':100,'usable':100,'itemCount':100,'dailyPctMagnitudeLessThan':.2},
      'strategyExpectedBeforeRun':{'originalDefaultMinHits':6,'passed':100,'hitsEach':11,'knownEach':14},
      'notificationExpectedBeforeRun':{'attempts':100,'callbacks':100,'uniqueCallbacks':100,'minGapVirtualMs':1200},
      'goldenPolicy':'capture first normal projection only if absent, after fixed contract assertions; otherwise compare the existing immutable JSON golden',
      'captureNormalGolden':capture,'existingGoldenSha256':None if capture else digest(golden.read_bytes()),
      'mutants':['scan-range','strategy-loss','notification-omission'],'classification':'synthetic-in-memory-noncandidate-faults-not-production-defects',
      'retries':0,'newMarketAcquisitions':0,'realNotifications':0,'accountWrites':0}
    (out/'plan.json').write_text(json.dumps(plan,indent=2)+'\n')
    commands=[('baseline',None,None),('scan-range','DTL74 scan range','SCAN_RANGE_REDUCED'),
              ('strategy-loss','DTL74 original positive','STRATEGY_PASS_COHORT_LOST'),
              ('notification-omission','DTL74 original notification','NOTIFICATION_OMITTED')]
    started=time.monotonic();records=[]
    for fault,pattern,marker in commands:
        remaining=30-(time.monotonic()-started)
        if remaining<=0:raise RuntimeError('whole group budget exhausted; no retry')
        env={k:os.environ[k] for k in ['PATH','LANG','LC_ALL','TZ'] if k in os.environ}
        env.update({'HOME':str(out),'TMPDIR':str(out),'DTL_PROBE_RESULTS':str(out)})
        if pattern:env['DTL_SYNTHETIC_REGRESSION_FAULT']=fault
        elif capture:env['DTL_CAPTURE_NORMAL_GOLDEN']='1'
        cmd=[a.node,'--max-old-space-size=256','--test','--test-concurrency=1','--test-reporter=tap']
        if pattern:cmd+=['--test-name-pattern',pattern]
        cmd+=[TEST];at=now()
        try:
            r=subprocess.run(cmd,cwd=ROOT,env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=remaining,preexec_fn=limits)
            stdout,stderr,code,timed=r.stdout,r.stderr,r.returncode,False
        except subprocess.TimeoutExpired as e:
            stdout,stderr,code,timed=e.stdout or b'',e.stderr or b'',None,True
        (out/(fault+'.tap')).write_bytes(stdout);(out/(fault+'.stderr.log')).write_bytes(stderr)
        accepted=(code==0) if not pattern else (code is not None and code>0 and marker.encode() in stdout and b'AssertionError' in stdout)
        record={'mode':fault,'command':cmd,'startedAt':at,'finishedAt':now(),'exitCode':code,'timeout':timed,
                'expectedRegressionMarker':marker,'acceptedExpectedOutcome':accepted,'stdoutSha256':digest(stdout),'stderrSha256':digest(stderr)}
        records.append(record)
        (out/'receipt.json').write_text(json.dumps({'planSha256':digest((out/'plan.json').read_bytes()),'records':records,'allPlannedCasesCompleted':len(records)==4,
          'sourceFilesUnchanged':frozen_sources()==source,'elapsedSeconds':time.monotonic()-started,'marketAcquisitions':0,'realNotifications':0,'accountWrites':0},indent=2)+'\n')
        if not accepted:raise RuntimeError('unexpected outcome preserved; stopped without retries: '+fault)
    print(json.dumps({'records':len(records),'expectedOutcomes':sum(x['acceptedExpectedOutcome'] for x in records),'sourceFilesUnchanged':frozen_sources()==source,'output':str(out)}))
if __name__=='__main__':main()
