"""仅经冻结计划复核后显式执行一次；默认不执行任何业务。"""
import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import resource
import subprocess
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def emit(path, value):
    with path.open('x', encoding='utf-8') as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write('\n')
def limits():
    resource.setrlimit(resource.RLIMIT_CPU, (5, 5))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_FSIZE, (2*1024*1024, 2*1024*1024))
    os.sched_setaffinity(0, {min(os.sched_getaffinity(0))})
    os.nice(10)
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--approved-plan-sha256')
    args = parser.parse_args()
    plan_path = HERE/'plan.json'
    if not args.execute:
        parser.error('静态准备状态：不得默认执行；须root与独审冻结后显式授权')
    if args.approved_plan_sha256 != digest(plan_path):
        raise ValueError('冻结计划身份不符')
    plan = json.loads(plan_path.read_text())
    for item in plan['bindings']:
        if digest(ROOT/item['path']) != item['sha256']:
            raise ValueError('冻结源码/输入/工具身份不符: '+item['path'])
    actual_head = subprocess.check_output(['git','rev-parse','HEAD'], cwd=ROOT, text=True).strip()
    subprocess.run(['git','merge-base','--is-ancestor',plan['sourceBaseHead'],actual_head], cwd=ROOT, check=True)
    node = Path(plan['nodePath'])
    if digest(node) != plan['nodeSha256']:
        raise ValueError('Node身份不符')
    os.umask(0o077)
    out = Path(plan['privateOutput'])
    out.mkdir(mode=0o700)  # 固定runId且已存在即拒绝，不重试/覆盖
    emit(out/'claim.json', {'runId':plan['runId'],'planSha256':digest(plan_path),'startedAtNs':time.time_ns(),'attempt':1})
    # 复用原内核守卫；其自身含ENETUNREACH负控，失败不降级。
    guard_path = ROOT/'V6_BO/tests/helpers/deny-network-connect.py'
    spec = importlib.util.spec_from_file_location('original_network_guard', guard_path)
    guard = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(guard)
    start = time.monotonic()
    code = None
    timed_out = False
    error = None
    try:
        guard.deny_outbound()
        with (out/'stdout.raw').open('xb') as stdout, (out/'stderr.raw').open('xb') as stderr:
            completed = subprocess.run([str(node),'--max-old-space-size=128',str(HERE/'child.cjs'),str(ROOT),str(HERE/'fixture.json')],
                cwd=ROOT,stdin=subprocess.DEVNULL,stdout=stdout,stderr=stderr,timeout=15,preexec_fn=limits,
                env={'PATH':'/usr/bin:/bin','LANG':'C.UTF-8','TMPDIR':str(out)})
            code = completed.returncode
        if code != 0:
            raise ValueError('原业务控制未通过，保留失败，不重试')
        result = json.loads((out/'stdout.raw').read_text())
        if len(result['controls']) != 7 or result['runId'] != plan['runId']:
            raise ValueError('控制/运行身份不符')
        identities = {x['path']:x['sha256'] for x in plan['bindings']}
        if any(identities.get(x['path']) != x['sha256'] for x in result['loadedSources']):
            raise ValueError('实际加载源码不在静态闭包或字节不符')
    except subprocess.TimeoutExpired as exc:
        timed_out = True
        error = type(exc).__name__
    except Exception as exc:
        error = str(exc)
    finally:
        unchanged = all(digest(ROOT/x['path']) == x['sha256'] for x in plan['bindings'])
        emit(out/'receipt.json', {'runId':plan['runId'],'planSha256':digest(plan_path),'actualExecutionHead':actual_head,'sourceBaseHead':plan['sourceBaseHead'],'exitCode':code,
            'timeout':timed_out,'error':error,'retry':0,'elapsedSeconds':time.monotonic()-start,
            'sourceAndInputUnchanged':unchanged,'synthetic':True,'productionUsed':False,
            'passed':code==0 and not timed_out and error is None and unchanged,
            'rawFiles':[{'name':p.name,'size':p.stat().st_size,'sha256':digest(p)} for p in sorted(out.glob('*.raw'))]})
    if code != 0 or timed_out or error is not None or not unchanged:
        raise SystemExit(1)
if __name__ == '__main__':
    main()
