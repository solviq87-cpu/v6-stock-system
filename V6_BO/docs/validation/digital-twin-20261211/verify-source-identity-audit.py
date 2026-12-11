#!/usr/bin/env python3
"""Read saved states and fixed Git bytes; never starts Node or replays a strategy."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
PREFIX='source-identity-audit-baseline-'
sha=lambda b:hashlib.sha256(b).hexdigest()
def read(suffix):return json.loads((HERE/(PREFIX+suffix+'.json')).read_text())
def git(base,name):return subprocess.check_output(['git','show',base+':V6_BO/'+name],cwd=ROOT)
def sources(case):return {row['path']:row['sha256'] for row in case['parsed']['sourceFiles']}
def verify():
    plan,result,receipt=read('plan'),read('result'),read('run-receipt')
    for row in receipt['artifacts']:
        body=(ROOT/row['path']).read_bytes()
        assert sha(body)==row['sha256'] and len(body)==row['bytes'],row['path']
    # This checker validates historical Git objects, not a moving worktree version.
    for row in plan['sourceExportFiles']:
        body=subprocess.check_output(['git','show',plan['sourceCommit']+':'+row['path']],cwd=ROOT)
        assert len(body)==row['bytes'] and sha(body)==row['sha256']
        assert subprocess.check_output(['git','hash-object','--stdin'],input=body,cwd=ROOT).decode().strip()==row['gitBlob']
    cases=result['cases'];assert len(cases)==3
    for c in cases:
        assert c['exitCode']==0 and not c['timedOut'] and c['parseError'] is None
        assert json.loads((ROOT/c['stdout']['path']).read_text())==c['parsed']
        assert c['commentOnlyChangeVerified'] and c['copySourceUnchangedDuringChild']
        p=c['parsed'];assert p['freshProcess']['analysisLoaded'] and p['freshProcess']['myrulesLoaded'] and p['freshProcess']['baziLoaded']
        assert p['executeCallbackCalls']==0 and p['canTrade'] is False and p['canNotify'] is False
        assert p['fixture']=={'symbol':'600001','bars':44,'from':'2025-01-01','through':'2025-02-13','source':'fixture','naturalDays':True,'seed':19}
    a,b,c=[x['parsed'] for x in cases]
    assert len({p['freshProcess']['pid'] for p in [a,b,c]})==3
    assert len({p['historyFingerprint'] for p in [a,b,c]})==1
    for name in ['analysis.js','myrules.js']:
        assert sources(cases[0])[name]==sha(git(plan['sourceCommit'],name))
    assert sources(cases[1])['analysis.js']==sha(git(plan['sourceCommit'],'analysis.js')+plan['markers']['analysis.js'].encode())
    assert sources(cases[1])['analysis.js']!=sources(cases[0])['analysis.js']
    assert sources(cases[1])['myrules.js']==sources(cases[0])['myrules.js']
    assert sources(cases[2])['analysis.js']==sources(cases[0])['analysis.js']
    assert sources(cases[2])['myrules.js']==sha(git(plan['sourceCommit'],'myrules.js')+plan['markers']['myrules.js'].encode())
    assert cases[0]['copiedSourceChanges']==[] and cases[1]['copiedSourceChanges']==['V6_BO/analysis.js'] and cases[2]['copiedSourceChanges']==['V6_BO/myrules.js']
    assert a['response']['experiment']['reused'] is False and b['response']['experiment']['reused'] is True
    assert a['response']['experiment']['registrationId']==b['response']['experiment']['registrationId']
    assert a['response']['experiment']['resultId']==b['response']['experiment']['resultId']
    assert a['response']['reportDigest']==b['response']['reportDigest'] and b['journalBytesUnchanged']
    for p in [a,b,c]:
        assert p['registration']['observedModuleCount']==692 and not p['registration']['observedHasAnalysis'] and p['registration']['observedHasMyrules']
        assert p['reader']['reportStatus']=='original-stored-report-not-recomputed'
        assert p['reader']['selectedResultId']==a['response']['experiment']['resultId']
    assert b['registration']['observedProgramFingerprint']==b['registration']['reconstructedCurrentListedCorpusFingerprint']
    assert c['registration']['observedProgramFingerprint']!=c['registration']['reconstructedCurrentListedCorpusFingerprint']
    assert c['response'] is None and c['error']['message']=='实验ID已冻结，不能更改数据、参数、版本、种子或源码观察' and c['journalBytesUnchanged']
    assert result['repositorySourcesUnchanged'] and result['repositorySourceAfter']==plan['originalRepositorySourceBefore']
    assert result['freshPidsDistinct'] and result['analysisObservationGapReproduced'] and result['coveredMyrulesChangeRejected']
    return {'schemaVersion':1,'status':'saved-three-fresh-process-evidence-and-fixed-Git-identities-matched','newNodeRuns':0,'newStrategyRuns':0,
            'caseCount':3,'sourceFileCount':len(plan['sourceExportFiles']),'observedModuleCount':692,'analysisCommentIdentityGap':True,
            'coveredMyrulesCommentRejected':True,'behaviorRegressionEstablished':False,'coreFixed':False,
            'sourceCommit':plan['sourceCommit'],'checkerSha256':sha(Path(__file__).read_bytes()),
            'inputs':[{'path':str((HERE/(PREFIX+s+'.json')).relative_to(ROOT)),'sha256':sha((HERE/(PREFIX+s+'.json')).read_bytes())} for s in ['plan','result','run-receipt']]}
if __name__=='__main__':
    result=verify()
    if len(sys.argv)==2 and sys.argv[1]=='--save':
        with (HERE/'source-identity-audit-independent.json').open('x',encoding='utf-8') as f:json.dump(result,f,ensure_ascii=False,indent=2);f.write('\n')
    elif len(sys.argv)!=1:raise SystemExit('optional --save, refuses overwrite')
    print(json.dumps(result,ensure_ascii=False))
