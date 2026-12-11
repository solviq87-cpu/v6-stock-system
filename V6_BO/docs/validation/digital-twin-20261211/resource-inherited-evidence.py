#!/usr/bin/env python3
"""Preserve existing resource/fault assertions; never execute JS or tests.

All source checks use immutable local Git objects. Newer working-copy changes
cannot make an old exact-CI receipt falsely appear corrupt. --write creates
only the two companion documents; --check is read-only and the default.
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
TESTED='e10ffff165ddfa5db4e9c57930ea8613c149f957'
RECEIPT_COMMIT='ff0cf4b33c2ff7279821694e2d90ab623d9d20a6'
INHERITED_COMMIT='39a850981fcee0759b242a03533e2ed300eacc3d'
PASSED=Path('/workspace/scratch/e10-main-passed-lines.txt')
JSON=HERE/'resource-inherited-evidence.json'
MD=HERE/'resource-inherited-evidence.md'
TESTS=['worker-admission-cpu.test.js','worker-admission-native.test.js','worker-admission-budget.test.js',
       'worker-budget-jobs.test.js','research-disk-worker-isolation.test.js','cloud-worker-failure-isolation.test.js',
       'optional-startup-isolation.test.js','risk-workbench-runtime-isolation.test.js','decision-center-background.test.js',
       'shortline-notice-faults.test.js','fayo-scheduler-liveness.test.js','fayo-h01-host-resources.test.js']
SOURCES=['src/server/worker-admission-budget.js','scripts/benchmark-worker-admission.js',
         'tests/helpers/worker-admission-fixture.js','tests/helpers/worker-admission-fixture-preload.cjs',
         'src/server/optional-research-control.js','src/server/research-workspace-job.js',
         'src/server/stock-observation-job.js','src/server/research-disk-operations.js']
sha=lambda body:hashlib.sha256(body).hexdigest()


def git(*args):
    return subprocess.check_output(['git',*args],cwd=ROOT,env={**os.environ,'GIT_TERMINAL_PROMPT':'0'})


def raw(commit,path):
    return git('show',commit+':'+path)


def binding(commit,path):
    body=raw(commit,path)
    return {'commit':commit,'path':path,'bytes':len(body),'sha256':sha(body),
            'gitBlob':git('rev-parse',commit+':'+path).decode().strip()}


def assertion(path,needle):
    lines=raw(TESTED,path).decode().splitlines()
    found=[{'line':i+1,'verbatim':line} for i,line in enumerate(lines) if needle in line]
    assert found,'missing original assertion: '+path+' '+needle
    return {'needle':needle,'matches':found}


def test_binding(name,passed):
    path='V6_BO/tests/'+name;row=binding(TESTED,path)
    titles=re.findall(r"^test\('([^']+)'",raw(TESTED,path).decode(),re.M)
    selected=[]
    for title in titles:
        lines=[{'extractLine':i+1,'verbatim':line} for i,line in enumerate(passed)
               if re.fullmatch(r'ok \d+ - '+re.escape(title),line)]
        assert len(lines)==1,'ambiguous/missing CI pass: '+title
        selected.append({'title':title,**lines[0]})
    return {**row,'exactPassLines':selected,'scope':'literal top-level test declarations only; dynamic/nested tests not exhaustively enumerated','newExecution':False}


def check():
    value=json.loads(JSON.read_text())
    assert sha(Path(__file__).read_bytes())==value['checkerSha256']
    assert sha(MD.read_bytes())==value['markdownSha256']
    for group in ['initialTwelveTestBindings','initialEightSourceBindings','supplementalTestBindings']:
        for row in value[group]:
            body=raw(row['commit'],row['path'])
            assert sha(body)==row['sha256'] and len(body)==row['bytes']
            assert git('rev-parse',row['commit']+':'+row['path']).decode().strip()==row['gitBlob']
    for row in value['referenceBindings']:
        assert sha(raw(row['commit'],row['path']))==row['sha256']
    if PASSED.exists():
        assert sha(PASSED.read_bytes())==value['ci']['passedExtractSha256']
        lines=PASSED.read_text().splitlines()
        for row in value['initialTwelveTestBindings']+value['supplementalTestBindings']:
            for passed in row['exactPassLines']:assert lines[passed['extractLine']-1]==passed['verbatim']
        state='matched'
    else:state='original scratch extract unavailable; selected exact lines retained, no new CI authentication'
    print(json.dumps({'state':'old-Git-and-artifact-bindings-matched','passedExtract':state,
                      'initialTestFiles':12,'initialSourceFiles':8,'supplementalTestFiles':1,
                      'testsExecuted':0,'javascriptExecuted':0,'faultsInjected':0,'networkRequests':0}))


def build():
    if JSON.exists() or MD.exists():raise FileExistsError('existing evidence is immutable; use --check')
    passed=PASSED.read_text().splitlines()
    tests=[test_binding(name,passed) for name in TESTS]
    sources=[binding(TESTED,'V6_BO/'+name) for name in SOURCES]
    supplemental=[{**test_binding('optional-research-control.test.js',passed),
                   'auditPhase':'supplemental source/pass-line binding after the initial12/8 read; not silently counted as initial audit'}]
    receipt_path='V6_BO/docs/validation/digital-twin-20261211/integration-1010-merged.json'
    inherited_path='V6_BO/docs/validation/digital-twin-20261211/inherited-controls.json'
    legacy_path='docs/validation/fayo-intelligence-skills-1.2/B13-B15-B31-native-acceptance.json'
    receipt=json.loads(raw(RECEIPT_COMMIT,receipt_path));assert receipt['headSha']==TESTED
    inherited=json.loads(raw(INHERITED_COMMIT,inherited_path))
    legacy=json.loads(raw(TESTED,legacy_path))
    refs=[binding(RECEIPT_COMMIT,receipt_path),binding(INHERITED_COMMIT,inherited_path),binding(TESTED,legacy_path)]
    controls=[]
    def add(name,test,needles,proved,limit,kind,items):
        path='V6_BO/tests/'+test
        controls.append({'name':name,'testPath':path,'commit':TESTED,'evidenceKind':kind,'originalItems':items,
                         'actualAssertions':[assertion(path,n) for n in needles],'proved':proved,'notProved':limit,'newExecution':False})
    add('B31实际同负载CPU与核心HTTP','worker-admission-cpu.test.js',
        ['benchmark({rounds:1,jobs:4,repetitions:8,coreReads:16,advancedReads:3})','sample.completedJobs,4','sample.requestFailures,0','sample.riskWorkersAdmitted,3'],
        '真实单CPU亲和性私有full-server中，原factor计算worker与实际风险HTTP同窗，固定/自适应两种准入完成相同输入输出；有真实CPU与请求观测',
        '合成因子/空私有账户；不是行情源、全市场策略、历史回测、学习、通知全部并发；无OS优先级、生产延迟SLA或持续极限承载证明',
        'native-full-service-finite-concurrent-CPU-and-HTTP',['66.g','65'])
    add('B13/B15原full-service准入/恢复','worker-admission-native.test.js',
        ["service.command('hold'",'refused.every(row=>row.ok===false)',"nativeRisk.admitted,1",'unchanged original demand creates no additional job'],
        '两个真实held后台worker占槽时六optional wrapper拒绝；原页面/认证风险读取/风险worker仍可用；释放后原demand恢复且不重复分发',
        'held worker不是CPU洪峰；只验证原HTTP/worker准入，不代表全部实时行情链或任何研究工作负载都无阻塞',
        'native-held-workers-and-full-service-admission',['66.g','65'])
    add('实际慢盘worker与主loop推进','research-disk-worker-isolation.test.js',
        ['Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5)','a.saved?.length!==100',"b.code!=='WORKSPACE_BUSY'",'mainTimerProgressed:true'],
        '100次原cache保存仅worker注入5ms慢盘，主线程timer在完成前推进、第二请求忙拒、最终100文件；另有同步失败保护',
        '无行情/风险HTTP同一轮并发，不把它与B31不同试验相乘成全链；模拟慢盘不是生产磁盘根因',
        'native-disk-worker-with-explicit-synthetic-delay',['66.f','66.g','65'])
    add('嵌套worker共享原子槽','worker-admission-budget.test.js',
        ['nested worker actually stopped','replies.filter(x=>x.accepted).length,1','another root lease survives parent cleanup'],
        '真实线程同时争抢共享槽仅一个获准；停父后nested heartbeat停止，独立risk根lease保留',
        '不是OS CPU预留或真实业务吞吐；768/128MiB是声明old-generation预算，不是RSS上限',
        'native-worker-admission-primitive',['66.g','65'])
    add('wrapper多故障清理控制','worker-budget-jobs.test.js',
        ['class Worker extends EventEmitter','different existing job wrappers share two background slots',"['start-failure','error','exit','timeout']"],
        '原wrapper共享预算、风险独立、构造/异常/退出/超时清理与授权排队合同有控制',
        'Worker为EventEmitter替身，不能当实际CPU/全服务并发；各故障模式分开运行',
        'injected-worker-control-not-CPU-load',['66.g','65'])
    add('真实worker失败并且诊断存储不可用','cloud-worker-failure-isolation.test.js',
        ["{symbol:'invalid'}",'failed.diagnosticStatus,\'unavailable\'','the failed actual Worker has exited','next.result.canTrade,false'],
        '原真实Worker的非法输入在发源请求前失败，诊断路径非目录；保原文件、释放lease、随后新只读job成功；另三项为替身控制',
        '不是真实主源网络故障，更不是极端行情+全系统存储/通知故障；不借假Worker三例冒实际线程组合',
        'native-two-failure-local-wrapper-path',['65','24-partial','70-partial'])
    add('可选SDK正常启动隔离','optional-startup-isolation.test.js',
        ["['unconfigured', 'available', 'missing', 'throws', 'pending']",'original server did not become available','normalInitialization: true'],
        '原full-server正常init确实触SDK；缺包/抛错/悬挂等五模式两轮，页面/权限/风险unknown保持可用',
        '五模式分别执行、没有同时发生；不是所有模块或前端资源失效传播测试',
        'native-service-controlled-optional-dependency',['65'])
    add('派生账户journal独立失败恢复','risk-workbench-runtime-isolation.test.js',
        ['brokenPool=h.damage(pool),brokenPre=h.damage(pre)','a partial tick cannot claim both accounts completed observation',"group.notification.receiverConfirmed,false"],
        '两个派生journal可同时损坏；分开恢复只清自身错误，保缺口/兄弟历史/authority且send0',
        '不是行情、任务、存储、前端、通知同时故障；runtime实现本次未算入初始8源码闭包',
        'real-files-and-original-runtime-local-faults',['65','70-partial'])
    add('原optional持久暂停及写失败','optional-research-control.test.js',
        ['completion-not-confirmed','storage-unavailable','riskReservationChanged,false'],
        '真实worker drain中完成保存失败，重启仍paused/需授权恢复；坏控制档保守停optional并保risk原槽',
        '有限的控制档/worker组合；不是核心行情/通知全链容灾',
        'supplemental-native-worker-and-storage-control',['65','66.g','70-partial'])
    add('忙与hung等原调度控制','decision-center-background.test.js',
        ['background worker contention does not exhaust an unspent upstream attempt budget',"{ok:false,httpStatus:503,code:'WORKSPACE_BUSY'}"],
        '注入WORKSPACE_BUSY不耗供应商未执行尝试；scheduler-liveness另有never-settling检测而不自动释放重试',
        '注入/观测合同不是活跃CPU或真实源洪峰；检测hung不证明任务已完成',
        'component-injected-cadence-and-observation',['66-partial','65'])
    old_ids=['control-10','control-11','control-12','control-17','control-18','control-22','control-27','control-28']
    old=[{key:c[key] for key in ['id','testPath','testName','proved','originalConditionRefs']} for c in inherited['controls'] if c['id'] in old_ids]
    intersection=sorted(set(c['testPath'] for c in inherited['controls']) & set(t['path'] for t in tests))
    value={'schemaVersion':1,'kind':'inherited-resource-contention-and-fault-evidence-no-new-experiment',
           'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'originalItems':[66,65,24,70],
           'canonicalLedger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168','testedCommit':TESTED,
           'checkerSha256':sha(Path(__file__).read_bytes()),'initialTwelveTestBindings':tests,'initialEightSourceBindings':sources,
           'supplementalTestBindings':supplemental,'referenceBindings':refs,'controls':controls,
           'ci':{'jobUrl':receipt['backend']['jobUrl'],'originalBackendTotals':receipt['backend'],
                 'passedExtractPath':str(PASSED),'passedExtractSha256':sha(PASSED.read_bytes()),
                 'selectedInitialLiteralPassLines':sum(len(t['exactPassLines']) for t in tests),
                 'selectedSupplementalLiteralPassLines':sum(len(t['exactPassLines']) for t in supplemental),
                 'limits':'selected exact extracted pass lines + original full-CI receipt; not an independent authentication of the remote whole log'},
           'oldB13B15B31Measurement':{'path':legacy_path,'baselineCommit':legacy['baselineCommit'],
                 'sampleCount':len(legacy['sameWorkloadMeasurement']['samples']),
                 'protocol':legacy['sameWorkloadMeasurement']['samples'][0]['workload'],
                 'interpretation':legacy['measurementInterpretation'],
                 'identity':'original141 prior stage; original rep16/core24/advanced4 is not e10 CI rep8/core16/advanced3; no fresh measurement'},
           'alreadyInheritedCrashAndStorageControls':old,'testPathIntersectionWithOld41Controls':intersection,
           'coverage':{'66.a/b/c/d/e':'not-fully-evaluated: no same-round source/scanner/backtest/learning/notification workload competition proof',
                       '66.f/g':'partial existing actual worker/main-loop/full-service observations; no global realtime or SLA guarantee',
                       '65':'partial actual optional-dependency/worker/sibling-journal isolation; not every module/front-end',
                       '24/70':'partial local two-fault controls; extreme market+main/backup source+backlog+storage+notification simultaneous survival not proved',
                       '40/67':'prior capacity only volume constraint; crash/SIGKILL/storage references reused, not new counts'},
           'remainingNecessaryEvidence':'only if continuing these full clauses: same real service and actual tasks with observed overlap and scoped failure propagation; never multiply separate component passes into one combined run',
           'newFunctionalCounterexampleLocated':False,'newStressProposedOrExecuted':False,
           'sourceBoundary':'8 initial implementation/helper files are bound, not a full dependency closure; initial guessed core/risk-workbench-runtime path was incorrect, actual server path was read from test require and not counted as hash-verified here',
           'owners':{'C':'original scheduler/worker/business wiring','A':'production safety/recovery','DTL':'isolated verification/evidence reuse','D':'formal display'},
           'execution':{'javascript':0,'tests':0,'fullServers':0,'faultInjections':0,'marketComputations':0,'networkRequests':0},
           'canTrade':False,'canNotify':False,'productionChanged':False}
    md=['# 原66/65/24/70：继承已有资源隔离证据','',
        '本包只读固定e10源码与原CI通过行，没有新并发实验或故障注入。原CI job149852928363的完整15331/15331回执来自ff0归档；本次直接绑定初审12测试文件、8份源码/helper，并补绑初审后读过的optional-control测试（单独标记，不回填成初始13/9）。不是完整运行依赖闭包。','',
        '|既有控制|实际适用证据|不能签收的范围|','|---|---|---|']
    for c in controls:md.append('|'+c['name']+'|'+c['proved']+'|'+c['notProved']+'|')
    md+=['',f"12文件选中{value['ci']['selectedInitialLiteralPassLines']}条原literal顶层pass行，补充文件{value['ci']['selectedSupplementalLiteralPassLines']}条；动态/嵌套标题未穷举，不把这些行当新测试、市场样本或原条款分母。逐行原文、行号、源码断言和Git blob/SHA均在JSON。",'',
         'B31有真实CPU/HTTP同窗，B13有真实worker准入隔离，100慢盘有真实worker与主loop推进；它们各自有价值，但并非同一轮完整行情/扫描/回测/学习/通知/保存同时执行。独立风险槽不等于OS调度优先或CPU/RSS预留，未证明生产SLA或持续最大负载。','',
         '旧B13-B15-B31-native-acceptance.json保留4份原历史同负载测量，协议rep16/core24/advanced4；原e10本测试协议rep8/core16/advanced3，身份分开。旧资料已明确CPU与核心HTTP P95改善不一致，不宣称生产提速，不为DTL重开已结项B31。','',
         '原inherited-controls control10–12的SIGKILL/幂等恢复，17/18/22/27/28的锁/存储/EIO均仅引用旧准确证据，不重复计新67/68实验。原40容量是参与率数学上界，也不代资源并发。','',
         '66.f/g、65只可登记现有有限组件/本地服务覆盖；66.a/b/c/d/e整条竞争及24/70的极端市场、主备源/网络、积压、磁盘、通知同时故障尚未完整证明。没有发现必须立刻新造的小型反例，不用门面编排或顺序stub拼出全链成功。后续若确需补，应预声明真实任务/接口、同场重叠和各故障边界，再独立认领，不能将分别通过的测试相乘。','',
         '复核只用本地Git旧对象：`python3 V6_BO/docs/validation/digital-twin-20261211/resource-inherited-evidence.py --check`。不要求最新C源码永远等于旧代码；缺Git对象则明确失败，不能改旧hash。原完整passed extract若已不在scratch，只说明原摘录不可重读，选中原文仍随JSON保留，不能据此虚构新CI认证。','',
         'C保原业务/准入/接线，A保生产安全与恢复，DTL只复用隔离证据；未改core/registry/rootdocs、生产、内核或费用。原实验身份sourceObservation遗漏analysis.js仅为root已登记的待核线索，本包没有开展该实验或修核心。','']
    with MD.open('x',encoding='utf-8') as stream:stream.write('\n'.join(md))
    value['markdownSha256']=sha(MD.read_bytes())
    with JSON.open('x',encoding='utf-8') as stream:json.dump(value,stream,ensure_ascii=False,indent=2);stream.write('\n')
    print(json.dumps({'state':'existing-evidence-projected','initialTestFiles':12,'initialSourceFiles':8,
                      'supplementalTestFiles':1,'newTests':0,'newFaults':0,'jsonSha256':sha(JSON.read_bytes())}))


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--write',action='store_true');parser.add_argument('--check',action='store_true');args=parser.parse_args()
    if args.write:build()
    else:check()
