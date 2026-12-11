#!/usr/bin/env python3
"""One fresh private copy, one baseline and two fresh-process controls. No repair.

Repository sources are read only; only isolated-copy comment markers change.
--check uses saved artifacts and Git objects, never any Node/API replay.
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import resource
import signal
import subprocess
import sys
import tempfile
import time

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
BASE='47bc3e4e3c0c8d7b315d8cd0f853b9ddd904a983'
SELECT=['V6_BO/src','V6_BO/strategies','V6_BO/myrules.js','V6_BO/bazi.js','V6_BO/analysis.js','V6_BO/scripts/unified-strategy-project.js','V6_BO/package.json']
MARKERS={'analysis.js':b'\n// DTL08 synthetic source-identity marker: analysis-only-v1\n',
         'myrules.js':b'\n// DTL08 synthetic source-identity marker: myrules-only-v1\n'}
sha=lambda b:hashlib.sha256(b).hexdigest()
canonical=lambda value:json.dumps(value,ensure_ascii=False,separators=(',',':')).encode()


def git(*args,input=None):
    return subprocess.check_output(['git',*args],cwd=ROOT,input=input,env={**os.environ,'GIT_TERMINAL_PROMPT':'0'})


def blobs(commit):
    entries=[]
    for line in git('ls-tree','-r',commit,'--',*SELECT).decode().splitlines():
        info,name=line.split('\t');mode,kind,blob=info.split();assert mode in ['100644','100755'] and kind=='blob'
        entries.append((name,blob,mode))
    assert len(entries)<=1024
    output=git('cat-file','--batch',input=('\n'.join(b for _,b,_ in entries)+'\n').encode())
    cursor=0;values=[]
    for name,blob,mode in entries:
        end=output.index(b'\n',cursor);head=output[cursor:end].decode().split();assert head[:2]==[blob,'blob'];size=int(head[2]);cursor=end+1
        body=output[cursor:cursor+size];cursor+=size;assert output[cursor:cursor+1]==b'\n';cursor+=1
        values.append(({'path':name,'gitBlob':blob,'gitMode':mode,'bytes':size,'sha256':sha(body)},body))
    assert cursor==len(output) and sum(len(b) for _,b in values)<16*1024*1024
    return values


def original_snapshot():
    names=git('ls-files','--',*SELECT).decode().splitlines()
    rows=[{'path':p,'bytes':(ROOT/p).stat().st_size,'sha256':sha((ROOT/p).read_bytes())} for p in sorted(names)]
    return {'files':len(rows),'fingerprint':sha(canonical(rows))}


def copy_snapshot(program,names):
    return {p:sha((program/p.removeprefix('V6_BO/')).read_bytes()) for p in names}


def identity(path):
    b=path.read_bytes();return {'path':str(path.relative_to(ROOT)),'bytes':len(b),'sha256':sha(b)}


def store(path,value):
    with path.open('x',encoding='utf-8') as stream:json.dump(value,stream,ensure_ascii=False,indent=2);stream.write('\n')


def limits():
    resource.setrlimit(resource.RLIMIT_CPU,(45,45));resource.setrlimit(resource.RLIMIT_CORE,(0,0))


def child(prefix,stage,program,journal):
    out=HERE/(prefix+'-'+stage+'.stdout.log');err=HERE/(prefix+'-'+stage+'.stderr.log')
    command=[sys.executable,str(ROOT/'V6_BO/tests/helpers/deny-network-connect.py'),'node','--max-old-space-size=512',str(HERE/'source-identity-audit-child.cjs'),str(program),str(journal),stage]
    # No credentials/config bindings or optional research file inherited.
    env={k:os.environ[k] for k in ['PATH','LANG','LC_ALL','TZ'] if k in os.environ}
    started=time.monotonic();timed_out=False
    with out.open('xb') as stdout,err.open('xb') as stderr:
        process=subprocess.Popen(command,cwd=program,env=env,stdout=stdout,stderr=stderr,start_new_session=True,preexec_fn=limits)
        while True:
            pid,status,usage=os.wait4(process.pid,os.WNOHANG)
            if pid:process.returncode=os.waitstatus_to_exitcode(status);break
            if time.monotonic()-started>=55:
                timed_out=True
                try:os.killpg(process.pid,signal.SIGKILL)
                except ProcessLookupError:pass
                _,status,usage=os.wait4(process.pid,0);process.returncode=os.waitstatus_to_exitcode(status);break
            time.sleep(.01)
    parsed,error=None,None
    try:parsed=json.loads(out.read_text())
    except (ValueError,UnicodeError) as exception:error=str(exception)
    return {'stage':stage,'exitCode':process.returncode,'timedOut':timed_out,'elapsedSecondsWholeChild':time.monotonic()-started,
            'commandRole':'original APIs under copied program; private absolute paths retained only in local plan',
            'postExitExactChildRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},
            'stdout':identity(out),'stderr':identity(err),'parsed':parsed,'parseError':error}


def run(run_id):
    prefix='source-identity-audit-'+run_id
    assert not list(HERE.glob(prefix+'*')),'existing run-id cannot be overwritten/retried'
    initial_repo=original_snapshot();exported=blobs(BASE);names=[r['path'] for r,_ in exported]
    parent=Path(tempfile.mkdtemp(prefix='fayo-dtl-source-identity-'));os.chmod(parent,0o700)
    program=parent/'program';program.mkdir(mode=0o700);journal=parent/'research';journal.mkdir(mode=0o700)
    rawdir=parent/'source-receipts';rawdir.mkdir(mode=0o700)
    for row,body in exported:
        target=program/row['path'].removeprefix('V6_BO/');target.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
        with target.open('xb') as stream:stream.write(body)
        target.chmod(0o600)
    original={name:(program/name).read_bytes() for name in MARKERS}
    for name,body in original.items():
        with (rawdir/('baseline-'+name)).open('xb') as stream:stream.write(body)
    before=copy_snapshot(program,names)
    plan={'schemaVersion':1,'version':'dtl08-original-experiment-source-observation-audit-v1','runId':run_id,'sourceCommit':BASE,
          'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7618420315',
          'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
          'hypothesis':'analysis.js direct dependency omitted by original experiment sourceObservation may allow same-ID old-result reuse after file SHA changes',
          'stages':['baseline','analysis-comment','myrules-comment-control'],'fixture':'original native-strategy-experiment.test:44 synthetic natural dates,600001,seed19; no real market',
          'sourceExportFiles':[row for row,_ in exported],'originalRepositorySourceBefore':initial_repo,
          'exportFingerprint':sha(canonical(before)),'markers':{name:marker.decode() for name,marker in MARKERS.items()},
          'limits':{'nodeOldSpaceMiBEach':512,'cpuSecondsEach':45,'outerSecondsEach':55,'coreBytes':0},
          'network':'original seccomp wrapper and negative control before each fresh Node; clean env, optional research file absent',
          'tools':[identity(Path(__file__)),identity(HERE/'source-identity-audit-child.cjs'),identity(ROOT/'V6_BO/tests/helpers/deny-network-connect.py')],
          'privateEvidence':{'retained':True,'publicAbsolutePathIncluded':False,'note':'full synthetic experiment/account/report and actual copied source variants kept privately; public artifacts contain only identities/states/hashes'},
          'preflight':{'latestDevObserved':BASE,'targetGitBlob':'d055aa52059986037a61b387d1357d93faf3fad4',
             'currentPrFilesChecked':{'1025':14,'1024':9,'1021':90,'1018':9,'1017':40,'1015':25},
             'targetOrAnalysisTouchedInCheckedPrFiles':False,'existingTests':'e10 ok8756/8757 cover changed observed unified source, not exact missing-analysis fresh-process case',
             'scope':'read-only preflight snapshot; later PR movement does not relabel this fixed Git audit'},
          'canTrade':False,'canNotify':False,'coreModified':False}
    store(HERE/(prefix+'-plan.json'),plan)
    # The private locator is not published in Git; it is not a new data store.
    with (parent/'audit-location.json').open('x') as stream:json.dump({'program':str(program),'journal':str(journal),'planSha256':sha((HERE/(prefix+'-plan.json')).read_bytes())},stream)
    cases=[]
    for stage in plan['stages']:
        for name,body in original.items():(program/name).write_bytes(body)
        changed_name='analysis.js' if stage=='analysis-comment' else 'myrules.js' if stage=='myrules-comment-control' else None
        if changed_name:
            changed=original[changed_name]+MARKERS[changed_name];(program/changed_name).write_bytes(changed)
            with (rawdir/(stage+'-'+changed_name)).open('xb') as stream:stream.write(changed)
        current=copy_snapshot(program,names);changed_paths=[p for p in names if current[p]!=before[p]]
        assert changed_paths==([] if changed_name is None else ['V6_BO/'+changed_name])
        case=child(prefix,stage,program,journal)
        case['copiedSourceChanges']=changed_paths;case['commentOnlyChangeVerified']=not changed_name or (program/changed_name).read_bytes()==original[changed_name]+MARKERS[changed_name]
        case['copySourceFingerprintBeforeChild']=sha(canonical(current));case['copySourceUnchangedDuringChild']=current==copy_snapshot(program,names)
        cases.append(case)
        if case['exitCode']!=0 or case['parsed'] is None:break
    after_repo=original_snapshot()
    result={'schemaVersion':1,'runId':run_id,'sourceCommit':BASE,'classification':'synthetic-file-identity-observation-only-not-behavior-or-return-regression',
            'cases':cases,'repositorySourcesUnchanged':initial_repo==after_repo,'repositorySourceAfter':after_repo,
            'noAutomaticRetry':True,'originalReportsMetricsRepublished':False,'privateEvidenceRetained':True,
            'canTrade':False,'canNotify':False,'coreFixed':False,'productionChanged':False}
    if len(cases)==3 and all(c['parsed'] and c['exitCode']==0 for c in cases):
        a,b,c=[case['parsed'] for case in cases]
        result['freshPidsDistinct']=len({x['freshProcess']['pid'] for x in [a,b,c]})==3
        result['analysisObservationGapReproduced']=bool(a['response'] and b['response'] and b['response']['experiment']['reused'] is True and b['executeCallbackCalls']==0 and
            a['response']['experiment']['resultId']==b['response']['experiment']['resultId'] and a['response']['reportDigest']==b['response']['reportDigest'] and
            b['journalBytesUnchanged'] and not b['registration']['observedHasAnalysis'] and
            b['registration']['observedProgramFingerprint']==b['registration']['reconstructedCurrentListedCorpusFingerprint'])
        result['coveredMyrulesChangeRejected']=bool(c['response'] is None and c['error'] and '已冻结' in c['error']['message'] and c['executeCallbackCalls']==0 and c['journalBytesUnchanged'])
        result['interpretation']='gap reproduced for comment-only file identity, not behavior/output degradation' if result['analysisObservationGapReproduced'] else 'hypothesis not established; preserve observations and do not force a bug conclusion'
    else:result['interpretation']='group incomplete/failure preserved; no source omission outcome certified'
    store(HERE/(prefix+'-result.json'),result)
    artifacts=[identity(HERE/(prefix+'-'+suffix+'.json')) for suffix in ['plan','result']]+[identity(HERE/'source-identity-audit-child.cjs'),identity(Path(__file__))]
    artifacts += [case[s] for case in cases for s in ['stdout','stderr']]
    store(HERE/(prefix+'-run-receipt.json'),{'schemaVersion':1,'kind':'actual-three-fresh-child-source-identity-audit-not-core-fix','sourceCommit':BASE,'artifacts':artifacts,
        'repositorySourcesUnchanged':result['repositorySourcesUnchanged'],'privateOriginalAndMarkerSourceBytesRetained':True,'canTrade':False,'canNotify':False})
    print(json.dumps({'completedChildren':len(cases),'analysisGapReproduced':result.get('analysisObservationGapReproduced'),
                      'myrulesControlRejected':result.get('coveredMyrulesChangeRejected'),'repositorySourcesUnchanged':result['repositorySourcesUnchanged'],
                      'privateEvidenceRoot':str(parent),'coreFixed':False},ensure_ascii=False))


def check(run_id):
    prefix='source-identity-audit-'+run_id;plan=json.loads((HERE/(prefix+'-plan.json')).read_text());result=json.loads((HERE/(prefix+'-result.json')).read_text());receipt=json.loads((HERE/(prefix+'-run-receipt.json')).read_text())
    for row in receipt['artifacts']:
        body=(ROOT/row['path']).read_bytes();assert sha(body)==row['sha256'] and len(body)==row['bytes']
    observed=[row for row,_ in blobs(plan['sourceCommit'])];assert observed==plan['sourceExportFiles']
    for case in result['cases']:assert json.loads((ROOT/case['stdout']['path']).read_text())==case['parsed']
    print(json.dumps({'state':'saved-artifact-and-fixed-Git-bindings-matched','childrenRetained':len(result['cases']),'newNodeRuns':0,'newExperiments':0}))


if __name__=='__main__':
    parser=argparse.ArgumentParser();g=parser.add_mutually_exclusive_group(required=True);g.add_argument('--run-id');g.add_argument('--check');args=parser.parse_args();run_id=args.run_id or args.check
    assert run_id and len(run_id)<=40 and run_id.isascii() and run_id.replace('-','').isalnum()
    run(run_id) if args.run_id else check(run_id)
