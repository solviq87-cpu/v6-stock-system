#!/usr/bin/env python3
"""Verify inherited crash-context documents and Git identities; never run crash code."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
JSON_FILE = HERE / 'inherited-crash-context.json'
MD_FILE = HERE / 'inherited-crash-context.md'


def sha(payload):
    return hashlib.sha256(payload).hexdigest()


def verify(data):
    assert data['checkerSha256'] == sha(Path(__file__).read_bytes())
    assert data['wholeItem67Accepted'] is False
    assert all(value == 0 for value in data['actionsThisTask'].values())
    sources = {}
    for artifact in data['sourceArtifacts']:
        path, commit = artifact['path'], artifact['commit']
        assert path.startswith(('docs/', 'V6_BO/')) and '..' not in Path(path).parts
        payload = subprocess.check_output(['git', 'show', commit + ':' + path], cwd=ROOT)
        assert len(payload) == artifact['bytes'] and sha(payload) == artifact['sha256'], path
        blob = subprocess.check_output(['git', 'rev-parse', commit + ':' + path], cwd=ROOT, text=True).strip()
        assert blob == artifact['gitBlob']
        sources[artifact['id']] = payload.decode('utf-8')
    for fact in data['exactFacts']:
        source = sources[fact['sourceRef']]
        if 'line' in fact:
            assert source.splitlines()[fact['line'] - 1] == fact['exactText'], fact['id']
        else:
            value = json.loads(source)
            for component in fact['jsonPointer'].strip('/').split('/'):
                value = value[int(component)] if isinstance(value, list) else value[component]
            assert value == fact['exactValue'], fact['id']
    facts = {fact['id'] for fact in data['exactFacts']}
    records = {record['id'] for record in data['records']}
    assert len(facts) == len(data['exactFacts']) and len(records) == len(data['records'])
    for record in data['records']:
        assert set(record['facts']).issubset(facts)
        assert all(record[key] for key in ['known', 'unknown', 'causalityBoundary', 'releaseCondition', 'observationOwner'])
    for condition in data['originalConditions']:
        assert set(condition['evidenceRecords']).issubset(records)
        assert condition['productionRootCauseAccepted'] is False
    support = data['currentFixExistingCiSupport']
    assert support['testName'] in sources['current-audit-test']
    assert re.fullmatch(r'ok \d+ - ' + re.escape(support['testName']), support['exactPassedLine'])


def link(artifact):
    relative = os.path.relpath(ROOT / artifact['path'], HERE).replace(os.sep, '/')
    return '[' + artifact['id'] + '](' + quote(relative, safe='/._-') + ')'


def render(data):
    out = ['# SIGABRT / OOM：继承已有证据，保留未知因果', '',
           '继续原DTL 67.e/f，沿[共享#168原认领](' + data['inheritedClaim'] + ')接续；不是新专项、新事故调查或新崩溃实验。本轮新增网络请求、生产读取/写入、测试子进程、发送信号、OOM/压力、市场计算、真实通知/交易和费用全部为0。', '',
           '## 当前可以确认的继承范围', '',
           '已把原A/C材料中的SIGABRT和OOM研究、真实有限现场观察、旧推断及后续范围解除分开保存。这里的“已继承”是准确文档与源码内容可追溯，不代表DTL独立认证了没有持有的原始stderr、宿主系统日志或生产根因；原67整项不签收。', '',
           '|原条件|本包状态|不能据此宣称|', '|---|---|---|']
    for condition in data['originalConditions']:
        out.append('|' + condition['id'] + ' ' + condition['requirement'] + '|' + condition['state'] + '|真实生产根因或全部67已验收|')
    out += ['', '## 七类历史上下文分别看', '']
    for record in data['records']:
        out += ['### ' + record['id'], '',
                '原观察责任：' + record['observationOwner'] + '。', '',
                '原时间：' + '；'.join(key + '=' + value for key, value in record['time'].items()) + '。', '',
                '原材料已记事实：' + record['known'], '',
                '未知：' + record['unknown'], '',
                '因果边界：' + record['causalityBoundary'], '',
                '原责任链解除/接续条件：' + record['releaseCondition'], '',
                '逐字来源索引：' + '、'.join(record['facts']) + '。', '']
    out += ['## 对用户最重要的界限', '',
            '- 原离线审计的12,800,000字节/400000匹配是合成输入；48MiB是V8旧生代参数。它不是生产负载、进程RSS或宿主总内存上限。旧数组计数与修复后逐项计数可从Git核实，旧SIGABRT/heap OOM原stderr未由本包取得。',
            '- 两次进程启动、Guardian 61个boot PID及有限日志窗口都不能直接换算为真实崩溃/OOM次数。有限日志未匹配OOM也不能证明全部历史没有OOM。',
            '- 早期F02 pending与后续正式accepted按时间分别保留。后续有限源码身份验收没有自动查明退出原因；F07解除旧缓存范围推定也没有要求为此再重启。',
            '- 原SIGKILL/EIO是临时合成控制；旧worker预算和本压力old-space/RSS各有边界，不能混为同一生产事故或预测未来故障。', '',
            '## 准确文件与身份', '',
            '每份来源保存固定Git提交、blob、SHA256和字节数。原时间和23个具体句子/JSON字段原样保存在[inherited-crash-context.json](inherited-crash-context.json)，以下链接只用于阅读；身份以记录的Git对象为准。', '',
            '|来源|准确Git提交|SHA256|', '|---|---|---|']
    for artifact in data['sourceArtifacts']:
        out.append('|' + link(artifact) + '|`' + artifact['commit'] + '`|`' + artifact['sha256'] + '`|')
    support = data['currentFixExistingCiSupport']
    out += ['', '修复后另有原准确e10 CI通过行（不是本轮重跑）：`' + support['exactPassedLine'] + '`。该行只支持当前修复后受限合成输入通过，不证明旧失败stderr或生产OOM；来源通过行文件SHA保存在JSON。', '',
            '## 离线校验', '',
            '```sh', 'python3 V6_BO/docs/validation/digital-twin-20261211/inherited-crash-context.py --check', '```', '',
            '该标准库程序仅用只读Git核原文/字段、源码和hash，不加载或执行旧CLI、不启动Node，不触生产。需本地保留指定Git对象；缺对象明确失败，不用当前源码冒原身份。', '',
            data['unknownEvidencePolicy'], '',
            'A保留独立审计与真实事故核验，C保留原恢复/发布责任；DTL只继承隔离研究上下文，不新增服务或越权排障。为遵守本轮不新增网络请求，未再次POST共享台账，继续原已登记67.e/f认领。', '']
    return '\n'.join(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--write', action='store_true')
    action.add_argument('--check', action='store_true')
    args = parser.parse_args()
    data = json.loads(JSON_FILE.read_text(encoding='utf-8'))
    verify(data)
    expected = render(data)
    if args.write:
        MD_FILE.write_text(expected, encoding='utf-8')
    else:
        assert MD_FILE.read_text(encoding='utf-8') == expected, 'Chinese projection drift'
    print(json.dumps({'verified': True, 'boundSourceArtifacts': len(data['sourceArtifacts']),
                      'exactOriginalFacts': len(data['exactFacts']), 'contextRecords': len(data['records']),
                      'newNetworkRequests': 0, 'newCrashOrOomRuns': 0, 'productionRootCauseCertified': False}, ensure_ascii=False))


if __name__ == '__main__':
    main()
