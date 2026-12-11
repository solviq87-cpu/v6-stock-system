#!/usr/bin/env python3
"""Bind existing e10 source and exact CI pass lines; never execute JS/tests/network.

Only local `git show`/`git rev-parse` and Python standard-library reads are used.
The first projection creates two new files exclusively; --check is read-only.
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
FROZEN = 'e10ffff165ddfa5db4e9c57930ea8613c149f957'
PASS_FILE = Path('/workspace/scratch/e10-main-passed-lines.txt')
CI_RECEIPT = HERE / 'integration-1010-merged.json'
SOURCES = ['V6_BO/feishuq.js', 'V6_BO/src/core/private-risk-feishu-delivery.js',
           'V6_BO/scripts/private-risk-notify.js', 'V6_BO/src/core/feishu-receipt.js',
           'V6_BO/src/server/feishu-transport-scheduler.js', 'V6_BO/src/server/feishu-security-queue.js',
           'V6_BO/src/server/assistant-send-authority.js', 'V6_BO/server.js']
TESTS = ['V6_BO/tests/private-risk-feishu-delivery.test.js',
         'V6_BO/tests/phase4-private-notification-freshness.test.js',
         'V6_BO/tests/assistant-priority-queue.test.js',
         'V6_BO/tests/feishu-transport-scheduler.test.js',
         'V6_BO/tests/assistant-security-queue.test.js',
         'V6_BO/tests/assistant-send-authority.test.js']
JSON_FILE = HERE / 'notification-inherited-layers.json'
MD_FILE = HERE / 'notification-inherited-layers.md'


def sha(body):
    return hashlib.sha256(body).hexdigest()


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT,
                                   env={**os.environ, 'GIT_TERMINAL_PROMPT': '0'})


def frozen(path):
    return git('show', FROZEN + ':' + path)


def citation(path, anchor, following=5):
    lines = frozen(path).decode('utf-8').splitlines()
    matches = [i for i, line in enumerate(lines) if anchor in line]
    if not matches:
        raise ValueError('frozen source anchor missing: ' + path + ' ' + anchor)
    start = matches[0]
    return {'path': path, 'commit': FROZEN, 'startLine': start+1,
            'anchor': anchor, 'verbatim': lines[start:start+following]}


def check():
    value = json.loads(JSON_FILE.read_text())
    assert value['projectionScriptSha256'] == sha(Path(__file__).read_bytes())
    assert value['markdownSha256'] == sha(MD_FILE.read_bytes())
    for row in value['sourceBindings']:
        body = frozen(row['path'])
        assert sha(body) == row['sha256'] and len(body) == row['bytes']
        assert git('rev-parse', FROZEN+':'+row['path']).decode().strip() == row['gitBlob']
    for row in value['protectedLoadEvidence']:
        assert sha((HERE/row['path']).read_bytes()) == row['sha256']
    assert sha(CI_RECEIPT.read_bytes()) == value['ciEvidence']['receiptSha256']
    if PASS_FILE.exists():
        assert sha(PASS_FILE.read_bytes()) == value['ciEvidence']['rawPassExtractSha256']
        lines = PASS_FILE.read_text().splitlines()
        for test in value['inheritedTests']:
            for passed in test['exactPassLines']:
                assert lines[passed['extractLine']-1] == passed['verbatim']
        raw_state = 'matched'
    else:
        raw_state = 'original scratch extract unavailable; retained exact selected lines only'
    print(json.dumps({'state': 'bindings-matched', 'rawPassExtract': raw_state,
                      'inheritedPassLines': value['inheritedPassLineCount'],
                      'testsExecuted': 0, 'javascriptExecuted': 0, 'notificationsSent': 0}))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    if args.check:
        check()
        return
    if JSON_FILE.exists() or MD_FILE.exists():
        raise FileExistsError('projection already exists; use --check (read-only)')
    assert git('rev-parse', FROZEN).decode().strip() == FROZEN
    protected = [{'path': p.name, 'sha256': sha(p.read_bytes())}
                 for p in sorted(HERE.glob('scan-limit*')) if p.is_file()]
    source_bindings = []
    for path in SOURCES+TESTS:
        body = frozen(path)
        assert body == (ROOT/path).read_bytes(), 'working source differs from frozen e10: '+path
        source_bindings.append({'path': path, 'sha256': sha(body), 'bytes': len(body),
                                'gitBlob': git('rev-parse', FROZEN+':'+path).decode().strip(),
                                'workingTreeEqualsFrozen': True})
    lines = PASS_FILE.read_text().splitlines()
    tests = []
    for path in TESTS:
        body = frozen(path).decode('utf-8')
        titles = re.findall(r"^test\('([^']+)'", body, flags=re.M)
        selected = []
        for title in titles:
            exact = [(i+1, line) for i, line in enumerate(lines)
                     if re.fullmatch(r'ok \d+ - '+re.escape(title), line)]
            assert len(exact) == 1, 'missing/ambiguous original CI pass line: '+title
            selected.append({'testTitle': title, 'extractLine': exact[0][0], 'verbatim': exact[0][1]})
        tests.append({'path': path, 'frozenCommit': FROZEN, 'declaredTests': len(titles),
                      'exactPassLines': selected, 'executedThisProjection': False,
                      'interpretation': 'existing isolated test pass, not production/real-device delivery'})
    ci = json.loads(CI_RECEIPT.read_text())
    assert ci['headSha'] == FROZEN and ci['backend']['failed'] == 0
    layers = [
        {'id': 'shared-queue', 'name': '共享串行队列', 'proved': '原queue按优先级/FIFO/上限/间隔/有限重试/看门狗执行；send不按文本或股票身份去重',
         'boundary': '重复payload洪峰只说明该组件没有内置合并，不能据此断言系统无上游去重；beforeSend是调用方检查接口，不是通用TTL策略',
         'tests': [TESTS[2]], 'source': [citation(SOURCES[0], 'function send(text, cb, opts)', 12),
                                            citation(SOURCES[0], "if (typeof job.beforeSend === 'function')", 7)]},
        {'id': 'manual-risk-digest', 'name': '手工持仓风险摘要独立CLI',
         'proved': 'CLI显式--send与本机同意开关；本地pending-unknown预留、锁/持久历史/摘要身份去重；报告asOf及发送中消耗的原15秒时效；未知不自动重试',
         'boundary': 'sendPrivateRiskSummary经独立CLI调用fetchImpl；e10 server没有调用它。15秒只属于这份手工报告/发送合同，不能套到所有消息或共享队列。gatewayAccepted不是设备收到，deliveredToDevice:false不是设备确认未收到',
         'tests': TESTS[:2], 'source': [citation(SOURCES[1], 'now-observed>15000', 3),
             citation(SOURCES[1], "status:'pending-unknown',at:now", 4),
             citation(SOURCES[1], 'const matching=prior.find', 11),
             citation(SOURCES[2], 'return sendPrivateRiskSummary', 2)]},
        {'id': 'shared-start-scheduler', 'name': '按机器人共享出站时隙',
         'proved': '同机器人共享1200ms请求开始间隔；不同机器人独立。scheduler只管开始容量，不等待某lane的网络回执；授权/时效由各调用方检查',
         'boundary': '原fixture有注入的时钟/队列参数，不是新5000洪峰或真实Feishu承载验证。普通hung回执不占OTP下一时隙的证明只覆盖独立lane结构',
         'tests': [TESTS[3]], 'source': [citation(SOURCES[4], 'shares only request-start capacity', 3),
             citation(SOURCES[4], 'function schedule({key', 3),
             citation(SOURCES[7], 'const feishuTransportScheduler=', 2)]},
        {'id': 'security-otp-lane', 'name': 'OTP独立安全队列',
         'proved': '安全lane默认maxQ20/retry0/guard10秒；P0、原challenge精确expiresAt及角色/配置/通道/isCurrent在派发前复核；server的pushVerifyCode接入',
         'boundary': 'OTP不是股票/重大市场风险。安全lane与业务私密队列是不同queue实例，只有transportScheduler共享；不能拿OTP优先级与到期测试签市场风险时效/不阻塞',
         'tests': [TESTS[3], TESTS[4]], 'source': [citation(SOURCES[5], 'minGap:1200,maxQ:20,retry:0,guardMs:10000', 3),
             citation(SOURCES[5], 'at>=expiresAt', 5),
             citation(SOURCES[7], 'function feishuSecurityQueue()', 10),
             citation(SOURCES[7], 'return feishuSecurityQueue().send', 7)]},
        {'id': 'business-private-queue', 'name': '原业务/助理P0私密通道',
         'proved': '获原review一次性批准的助理能力决定priority/beforeSend；pushAll走feishuSendPrivate→_fsPrivateQueue→同一transportScheduler，account_otp被助理准入排除',
         'boundary': '这是业务queue而非OTP独立lane。原P0发送授权测试的A08 system_alert是受控工程样例，不能借此证明所有市场重大风险producer已获P0、其正式TTL一致或排队后必发。活动普通job/有限重试仍保留该业务queue槽位',
         'tests': [TESTS[5]], 'source': [citation(SOURCES[6], "policy.sourcePolicy.purpose==='account_otp'", 2),
             citation(SOURCES[7], 'priority:_assistantGrant.priority', 2),
             citation(SOURCES[7], 'feishuSendPrivate(text, {...opts', 7),
             citation(SOURCES[7], 'const _fsPrivateQueue = FSQ.createQueue', 3),
             citation(SOURCES[7], 'scheduleAttempt:(job,attempt)=>feishuTransportScheduler.schedule', 2)]}
    ]
    assert 'sendPrivateRiskSummary' not in frozen(SOURCES[7]).decode('utf-8')
    count = sum(len(t['exactPassLines']) for t in tests)
    value = {'schemaVersion': 1, 'kind': 'existing-frozen-source-and-CI-pass-evidence-reuse-not-new-queue-experiment',
             'createdAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'frozenCommit': FROZEN,
             'ledger': 'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7615916847',
             'projectionScriptSha256': sha(Path(__file__).read_bytes()), 'sourceBindings': source_bindings,
             'ciEvidence': {'jobUrl': ci['backend']['jobUrl'], 'receiptPath': str(CI_RECEIPT.relative_to(ROOT)),
                            'receiptSha256': sha(CI_RECEIPT.read_bytes()), 'originalBackendTotals': ci['backend'],
                            'rawPassExtractPath': str(PASS_FILE), 'rawPassExtractSha256': sha(PASS_FILE.read_bytes()),
                            'scope': 'reuse exact selected pass lines from supplied e10 extract; does not rerun or independently authenticate remote CI; full scratch extract is not newly copied to Git'},
             'inheritedTests': tests, 'inheritedPassLineCount': count, 'layers': layers,
             'coverage': [{'item': '62.c', 'state': 'partial-inherited-component-evidence',
                           'proved': '手工摘要本地去重/unknown预留已有测试；共享queue无内置文本去重',
                           'remaining': '正式各producer身份/跨实例/跨通道/洪峰下完整去重，沿C/A原owner'},
                          {'item': '62.e', 'state': 'partial-inherited-component-evidence',
                           'proved': '手工15秒、OTP原expiresAt、助理当前授权/到期检查分别已有证据',
                           'remaining': '各市场风险真实producer正式时效合同与排队复核不能由任意实验TTL替代'},
                          {'item': '62.f', 'state': 'partial-inherited-interface-evidence',
                           'proved': 'OTP独立lane/共享时隙，业务P0优先级与授权接口分别有证据',
                           'remaining': '重大市场风险实际producer归类、业务queue活动普通job/重试影响、正式TTL及全链交付未完整签收'},
                          {'item': '70.a/70.b', 'state': 'not-fully-evaluated',
                           'proved': '组件未知/看门狗/到期/撤权路径已有隔离证据',
                           'remaining': '没有本轮极端市场+网络+积压+存储+通知同时故障的新复合实测，不签整体生存'},
                          {'item': '70.c', 'state': 'this-projection-isolated-read-only',
                           'proved': '本投影仅本地Git/文本/摘要，不运行旧JS/测试或通知，不触生产',
                           'remaining': '不代签所有历史/后续生产故障测试授权'}],
             'newFloodInterpretationBoundary': '20条P0的最后一次模拟尝试为24000虚拟ms，该情景没有正式时效hook；模拟接受不能称正式风险全部有效发送/设备收到，也不能把手工15秒硬套该队列。',
             'owners': {'DTL': '原条款隔离实验/证据复用', 'C': '正式producer语义、接线/发布/端到端合同',
                        'A': '安全OTP/授权与真实生产安全', 'D': '复用本分层数据展示，不在本线新建UI'},
             'protectedLoadEvidence': protected,
             'execution': {'javascriptExecuted': 0, 'testsExecuted': 0, 'queueRuns': 0, 'notificationsSent': 0,
                           'networkRequests': 0, 'operations': 'Python standard library + local Git read only'},
             'canTrade': False, 'canNotify': False, 'productionChanged': False}
    md = f'''# 原62.c/e/f与70：已验证通知层的分层复用

这是固定e10 `{FROZEN}`源码和原CI精确pass行的复用，不是新的通知实验。原job [149852928363]({ci['backend']['jobUrl']})完整15331/15331的既有回执保留；本次从6个原测试文件绑定{count}条精确通过行，**没有重跑JS、队列或小测试**。本地产物提供C/D解释依据，不签生产或设备回执。

| 层 | 已有证据 | 适用边界 |
|---|---|---|
| 共享feishuq | 优先级/FIFO/200上限/间隔/有限重试/看门狗 | 本身不按文本去重；beforeSend是调用方接口，不是统一TTL |
| 手工持仓风险摘要 | pending-unknown预留、本地持久去重；原报告15秒及发送阶段复查 | 独立CLI→fetchImpl；server未调用此函数。不能套到全部风险通知 |
| 共享transportScheduler | 同机器人1200ms开始间隔、不同机器人独立；不等待另一lane回执 | 只共享开始容量，各lane仍负担自己的授权/时效/回执 |
| OTP安全lane | maxQ20/retry0/guard10秒，P0、精确expiresAt/当前challenge/主实例/通道复核 | server.pushVerifyCode专用；不是市场股票风险通道 |
| 助理/业务私密queue | 原review一次性能力→pushAll→feishuSendPrivate→_fsPrivateQueue；共享scheduler | P0不能单凭标签获得豁免；业务queue不是OTP独立queue，活动job/补发仍占槽 |

手工摘要的gateway-accepted不是设备收到；deliveredToDevice:false表示没有设备送达证明，不能解释成设备确认未收到。其15秒是该手工报告/发送合同，不是所有消息共同有效期。

OTP与业务私密通道共用transportScheduler，但拥有不同queue实例。原“hung普通回执不挡OTP下一安全时隙”的测试不能升级为“重大市场风险也能越过业务queue当前普通job”。助理授权测试中的P0为A08 system_alert受控工程样例，不能替原市场风险producer批准、归类或验收。account_otp被助理发送能力排除，不能把两条授权路合并。

新洪峰的20条P0最后一次模拟尝试在24000虚拟毫秒；该情景没有正式时效hook。20次内存接受不等于20条正式风险全部有效发送或设备收到。悬挂案例10秒TTL只是实验beforeSend；既不能升正式policy，也不能倒过来用手工摘要15秒把全部queue判为过期。共享queue重复文本样本不证明上游系统不去重。

原62.c仅继承手工摘要本地身份去重/unknown预留，正式各producer/跨实例/跨通道完整去重仍待C/A；62.e分别继承手工15秒、OTP expiresAt、助理当前授权到期，不认证统一市场风险TTL；62.f仅继承优先级、OTP独立lane及业务P0接口，真实重大市场风险来源、当前业务槽位、时效与全链交付仍待原owner。70.a/b没有本轮极端市场+网络+积压+存储+通知同时故障的新组合实测；70.c本投影未触生产，不代签其余故障测试授权。都不把组件通过签成原条款完整完成。

JSON保留14份原源码/测试的Git blob与SHA256、原server/CLI接线摘录、逐条CI原文/行号、CI源提取文件摘要与原完整回执链接。原完整pass提取文件在scratch，本JSON固化选中行；若后来缺原提取文件，工具会明确其不可用，不虚构重新认证CI。源码身份与测试声明可从冻结Git重建。

原C负责正式producer语义/业务接线与发布，A负责安全OTP/授权及真实生产安全，D可复用本JSON作正式展示；本线不修核心或新建平台/UI。原8个scan-limit负载文件逐摘要保护，未修改registry/rootdocs，零费用、无采集/通知/账户或生产操作。

复核：仓库根运行 `python3 V6_BO/docs/validation/digital-twin-20261211/notification-inherited-layers.py --check`。它只读本地Git和文本，不执行JS或旧测试、不联网。首次投影的JSON/MD采用独占创建，已有产物不能覆盖；实际运行退出码由本次工具回执报告。
'''
    with MD_FILE.open('x', encoding='utf-8') as stream:
        stream.write(md)
    value['markdownSha256'] = sha(MD_FILE.read_bytes())
    for row in protected:
        assert sha((HERE/row['path']).read_bytes()) == row['sha256']
    with JSON_FILE.open('x', encoding='utf-8') as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write('\n')
    print(json.dumps({'state': 'inherited-evidence-projected', 'inheritedPassLines': count,
                      'queueRuns': 0, 'testsExecuted': 0, 'javascriptExecuted': 0,
                      'jsonSha256': sha(JSON_FILE.read_bytes())}))


if __name__ == '__main__':
    main()
