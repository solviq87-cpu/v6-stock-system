#!/usr/bin/env python3
"""One bounded native-clock audit group, or read-only saved-evidence verification."""
from pathlib import Path
import argparse
import datetime
import hashlib
import json
import os
import resource
import signal
import subprocess
import sys
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
BASE = '1c4fc67cb51a6db6768b61515f3dba46c69085e4'
WRAPPER = ROOT / 'V6_BO/tests/helpers/deny-network-connect.py'
CHILD = HERE / 'native-clock-audit.cjs'
NAMES = ['baseline','closed-false-existing-rejection-control','complete-false','final-false','quality-usable-false','quality-fresh-false','unreceived-revision-old-receipts','received-revision-legal-evening','legal-late-same-day-receipt']


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def identity(path):
    raw = path.read_bytes()
    return {'path':path.relative_to(ROOT).as_posix(),'bytes':len(raw),'sha256':sha(raw)}


def store(path, value):
    with path.open('x', encoding='utf-8') as stream:
        json.dump(value,stream,ensure_ascii=False,indent=2);stream.write('\n')


def sources():
    paths = list((ROOT/'V6_BO/src').rglob('*'))+list((ROOT/'V6_BO/strategies').rglob('*'))+[ROOT/'V6_BO/myrules.js',ROOT/'V6_BO/bazi.js']
    return [identity(path) for path in sorted(paths,key=lambda p:p.relative_to(ROOT).as_posix()) if path.is_file() and path.suffix in ('.js','.cjs','.mjs','.json')]


def render(plan,result):
    raw=result.get('parsed');records=raw['records'] if raw else []
    out=['# Native日线质量/修订时点：只复现，不修核心','',
         '接续原DTL03/05/31/60，[唯一共享#168]('+plan['ledger']+')。基线dev1c4fc67c；只执行一次有界合成控制组，原策略、阈值、参数与核心源码均未修改。','',
         '## 原语义与复用范围','',
         '读取原phase4/native daily/D42/adaptive控制，原测试已覆盖isClosed、晚到receipt、gap恢复和独立GPT/Python通道，未定位本组complete/final/quality/revisedAt精确组合。当前#1009/#1018/#1022文件清单均未触目标native文件，复核记录保存在coordination JSON。','',
         '保留原当日23:59:59.999上海日线研究截点；20点基线、22点已收到修订及23点当天合法收件都不改成15点拒绝。dailyModelClock只作已有质量参照，比较同一个夜间截点。','',
         '40根合成自然日OHLCV来自原native测试构造，第32索引为受影响bar。fourteen/bazi不补资金、竞价或因子以制造正式pass；GPT/Python独立上下文严格标明原测试式合成回执，不是实际模型运行或市场因子。原入口内部会调用其原纸面replay，本审计不提取交易/收益指标。','',
         '|控制|共享质量参照|native价格路径|当日价格结果同基线|次日匹配共享gap suffix|独立GPT/Python同基线|','|---|---|---|---|---|---|']
    for row in records:
        out.append('|'+ '|'.join(str(v) for v in [row['id'],row['sharedClockReference']['referenceVisible'],row['nativePriceAdmission'],all(row['target']['priceResultsEqualBaseline'].values()),all(row['next']['sharedReferenceSuffixProvenanceMatched'].values()),all(row['target']['independentChannelsEqualBaseline'].values())])+'|')
    out+=['','实际child退出码='+str(result['exitCode'])+'；超时='+str(result['timedOut'])+'。所有接受、拒绝和比较字段保存在原始stdout及result，不以总体unknown冒价数据已正确拒绝。','',
          '## 可以和不可以得出的结论','']
    counter=[r['id'] for r in records if r['counterexample']]
    out += ['本组实际反例：'+('、'.join(counter) if counter else '未观察到；不夸大缺陷')+'。','',
            '若某case共享参照不可用，但native当日fourteen/bazi没有“收盘K线不可用”且来源指纹匹配完整真实prefix，即说明坏bar进入了价格因子路径；原策略整体仍可能unknown。这不是实际交易或收益。次日来源指纹进一步区分旧完整prefix与断点后的suffix，不靠修改expected制造绿灯。','',
            '具体接续owner为C原研究/native入口责任线，A保留生产安全责任，DTL只交隔离反例。最小建议是复用既有质量与修订时钟规则或等价门禁，仍以原23:59截点比较，保留当前gap suffix和GPT/Python独立通道；本阶段没有实施修复，更没有升级策略/权重/风险门禁。','',
            '如果缺口未由原owner修复，本包状态仅为“反例已保存/交接”，不能称数据门禁已修或31/60整项完成。','',
            '## 运行、保存与只读核验','',
            '一个child先经原kernel禁网负控制再exec Node，512MiB old-space、55秒外层、CPU45秒/core0，unset可选研究文件。每条控制只评估一次；没有新行情、正式账户、真实通知、交易、生产动作或新费用。','',
            '源码692文件身份、工具/wrapper、预声明、完整stdout/stderr、实际退出后wait4资源和所有观察均保存；run-id独占拒绝覆盖，不自动重试。','',
            '```sh','python3 V6_BO/docs/validation/digital-twin-20261211/native-clock-audit.py --check '+plan['runId'],'```','',
            '此--check只校验已存文件与固定Git源码，不重新运行native或任何故障。','']
    return '\n'.join(out)


def check(run_id):
    plan,result,receipt=[json.loads((HERE/f'native-clock-audit-{run_id}-{name}.json').read_text()) for name in ['plan','result','run-receipt']]
    for row in receipt['artifacts']:
        path=ROOT/row['path'];assert sha(path.read_bytes())==row['sha256'] and path.stat().st_size==row['bytes'],row['path']
    for row in plan['sourceFiles']:
        raw=subprocess.check_output(['git','show',BASE+':'+row['path']],cwd=ROOT);assert sha(raw)==row['sha256'] and len(raw)==row['bytes']
    if result['parsed']:
        assert json.loads((ROOT/result['stdout']['path']).read_text())==result['parsed']
        assert [r['id'] for r in result['parsed']['records']]==NAMES
        assert result['parsed']['actualNativeCalls']==len(NAMES)
        assert all(r['canTrade'] is False and r['verifiedLive'] is False for r in result['parsed']['records'])
    assert (HERE/f'native-clock-audit-{run_id}.md').read_text()==render(plan,result)
    return {'verified':True,'retainedCases':len(result['parsed']['records']) if result['parsed'] else 0,'newNativeRunsByThisCheck':0}


def limits():
    resource.setrlimit(resource.RLIMIT_CPU,(45,45));resource.setrlimit(resource.RLIMIT_CORE,(0,0))


def run(run_id):
    assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()==BASE
    paths={name:HERE/f'native-clock-audit-{run_id}-{name}.json' for name in ['plan','result','run-receipt']}
    stdout,stderr=HERE/f'native-clock-audit-{run_id}.stdout.log',HERE/f'native-clock-audit-{run_id}.stderr.log'
    doc=HERE/f'native-clock-audit-{run_id}.md'
    assert not any(path.exists() for path in list(paths.values())+[stdout,stderr,doc]),'existing evidence cannot be overwritten'
    source=sources();tools=[Path(__file__),CHILD,WRAPPER,HERE/'native-clock-audit-coordination.json']
    plan={'schemaVersion':1,'runId':run_id,'originalItems':[3,5,31,60],'sourceCommit':BASE,
          'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7617225508',
          'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'classification':'one-bounded-synthetic-native-clock-audit-not-market',
          'cases':NAMES,'actualNativeCallsDeclared':9,'targetIndex':32,'dailyCutoff':'same-day 23:59:59.999 Asia/Shanghai, never changed to 15:00',
          'limits':{'oldSpaceMiB':512,'outerSeconds':55,'cpuSeconds':45,'coreBytes':0},'sourceFiles':source,'boundTools':[identity(path) for path in tools],
          'independentChannels':'only original-phase4-test-style synthetic GPT/Python contexts, not real model execution or production factors',
          'noCoreStrategyOrRiskChanges':True,'canTrade':False,'canNotify':False}
    store(paths['plan'],plan)
    env=dict(os.environ);env.pop('V6_OPTIONAL_RESEARCH_FILE',None)
    command=[sys.executable,str(WRAPPER),'node','--max-old-space-size=512',str(CHILD)]
    start=time.monotonic()
    with stdout.open('xb') as so,stderr.open('xb') as se:
        proc=subprocess.Popen(command,cwd=ROOT,env=env,stdout=so,stderr=se,preexec_fn=limits,start_new_session=True)
        timed_out=False
        while True:
            pid,status,usage=os.wait4(proc.pid,os.WNOHANG)
            if pid:proc.returncode=os.waitstatus_to_exitcode(status);break
            if time.monotonic()-start>=55:
                timed_out=True;os.killpg(proc.pid,signal.SIGKILL);_,status,usage=os.wait4(proc.pid,0);proc.returncode=os.waitstatus_to_exitcode(status);break
            time.sleep(.01)
    parsed,error=None,None
    try:parsed=json.loads(stdout.read_text())
    except (ValueError,UnicodeError) as exc:error=str(exc)
    result={'schemaVersion':1,'runId':run_id,'command':command,'exitCode':proc.returncode,'timedOut':timed_out,'elapsedSecondsWholeChild':time.monotonic()-start,
            'postExitExactChildRusage':{'maxRssKiB':usage.ru_maxrss,'userSeconds':usage.ru_utime,'systemSeconds':usage.ru_stime},
            'stdout':identity(stdout),'stderr':identity(stderr),'parsed':parsed,'parseError':error,'sourceFilesUnchanged':source==sources(),
            'auditCompletedNotCoreFixed':proc.returncode==0 and parsed is not None,'noAutomaticRetry':True,'canTrade':False,'canNotify':False,'productionChanged':False}
    store(paths['result'],result)
    with doc.open('x') as stream:stream.write(render(plan,result))
    artifacts=[identity(path) for path in [paths['plan'],paths['result'],doc,stdout,stderr]+tools]
    receipt={'schemaVersion':1,'kind':'actual-single-bounded-native-audit-group-not-repair','sourceCommit':BASE,'network':'original kernel deny-network-connect before Node exec; negative control required',
             'artifacts':artifacts,'sourceFilesUnchanged':result['sourceFilesUnchanged'],'coreModified':False,'canTrade':False,'canNotify':False}
    store(paths['run-receipt'],receipt)
    print(json.dumps({'auditExitCode':proc.returncode,'cases':len(parsed['records']) if parsed else 0,'counterexampleCases':[r['id'] for r in parsed['records'] if r['counterexample']] if parsed else [],'coreFixed':False},ensure_ascii=False))


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);mode=parser.add_mutually_exclusive_group(required=True);mode.add_argument('--run-id');mode.add_argument('--check');args=parser.parse_args();run_id=args.run_id or args.check
    assert run_id and len(run_id)<=40 and all(c.isascii() and (c.isalnum() or c=='-') for c in run_id)
    if args.check:print(json.dumps(check(run_id),ensure_ascii=False))
    else:run(run_id)
