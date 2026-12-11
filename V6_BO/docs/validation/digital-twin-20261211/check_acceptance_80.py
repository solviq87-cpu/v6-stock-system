#!/usr/bin/env python3
"""Validate/render the original DTL-80 acceptance projection; no market computation."""
from pathlib import Path
import argparse
import hashlib
import json
import os
from urllib.parse import quote

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[3]
DATA = HERE / 'acceptance-80.json'
DOC = HERE / 'ACCEPTANCE_80.md'
STATES = ['未开始', '执行中', '代码完成', '已合并', '已部署', '实际验收通过', '外部阻塞', '暂缓']


def link(label, path):
    target = quote(os.path.relpath(REPO / path, HERE).replace(os.sep, '/'), safe='/._-')
    return '[' + label.replace('[', '\\[').replace(']', '\\]') + '](' + target + ')'


def cell(value):
    return str(value).replace('|', '\\|').replace('\n', '<br>')


def validate(data):
    assert data['originalItemCount'] == 80
    assert sum(len(row['acceptanceConditions']) for row in data['items']) == 452
    assert data['canonicalLedger'] == 'https://github.com/solviq87-cpu/v6-stock-system/issues/168'
    assert data['newProjectCreated'] is False
    assert data['original182AndRadarDenominatorsChanged'] is False
    assert data['taskStates'] == STATES
    assert [row['id'] for row in data['items']] == list(range(1, 81))
    evidence = {row['id']: row for row in data['evidenceCatalog']}
    assert len(evidence) == len(data['evidenceCatalog'])
    paths = set()
    for row in data['items']:
        assert row['originalNumber'] == f"{row['id']:02d}"
        assert row['taskState'] in STATES
        assert row['title'] and row['engineeringStatus'] and row['experimentStatus']
        assert row['dataStatus']['status'] and row['dataStatus']['scope']
        assert isinstance(row['dataStatus']['blocksAll80'], bool)
        assert row['sourceAssets'] and row['knownLimits'] and row['nextExecutable']
        conditions = row['acceptanceConditions']
        assert conditions
        assert [c['id'] for c in conditions] == [f"{row['id']:02d}.{chr(97+i)}" for i in range(len(conditions))]
        assert len({c['requirement'] for c in conditions}) == len(conditions)
        for condition in conditions:
            assert condition['requirement'] and condition['verification']
            assert all(ref in evidence for ref in condition['evidence'])
        if row['wholeItemAccepted']:
            assert all(c['verification'] == '已验收' and c['evidence'] for c in conditions)
        assert all(ref in evidence for ref in row['evidence'])
        for blocker in row['externalBlockers']:
            assert all(blocker[k] for k in ['reason', 'owner', 'releaseCondition', 'blocks'])
        paths.update(row['sourceAssets'])
    for item in data['knownData']:
        paths.update(item['paths'])
    for item in data['evidenceCatalog']:
        if 'path' in item:
            paths.add(item['path'])
    for path in paths:
        absolute = (REPO / path).resolve()
        assert absolute.is_relative_to(REPO.resolve()), path
        assert absolute.is_file(), 'Missing asset: ' + path
    # Original long enumerations must remain explicit rather than reduced to a tick.
    assert len(data['items'][5]['acceptanceConditions']) == 12  # 11 business stages + classification
    assert len(data['items'][51]['acceptanceConditions']) == 6  # five horizons + maturity
    assert len(data['items'][79]['acceptanceConditions']) == 16  # 15 outputs + real execution/evidence
    completed = data['pendingExperiment']['results']
    assert completed is None or isinstance(completed, dict)
    if completed is not None:
        # Validate immutable receipt bindings only; never rerun the market study here.
        actual = json.loads((HERE / 'capacity-result.json').read_text(encoding='utf-8'))
        assert completed['cells'] == actual['cells']
        assert completed['classification'] == actual['classification']
        assert completed['calculatedAt'] == actual['calculatedAt']
        recorded = json.loads((HERE / 'capacity-independent.json').read_text(encoding='utf-8'))
        run = json.loads((HERE / 'capacity-run-receipt.json').read_text(encoding='utf-8'))
        assert completed['independentVerification']['resultSha256'] == recorded['resultSha256']
        assert hashlib.sha256((HERE / 'capacity-result.json').read_bytes()).hexdigest() == recorded['resultSha256']
        assert run['files']['capacity-result.json'] == recorded['resultSha256']
        assert hashlib.sha256((HERE / 'capacity-independent.json').read_bytes()).hexdigest() == run['files']['capacity-independent.json']
    return len(paths)


def render(data):
    out = ['# DTL 原80项逐条件验收投影', '',
           '本文件与 [acceptance-80.json](acceptance-80.json) 是原完整任务书的可恢复验收投影，唯一认领、最新状态与合并协调仍在 [共享总表 #168](' + data['canonicalLedger'] + ')。不新增专项，不增减80项，不改原182/Radar分母。', '',
           '当前快照：' + data['asOf'] + '；来源版本 `' + data['sourceSnapshot'] + '`。后续分支/PR可能继续推进，本文不是实时GitHub状态。', '',
           '## 如何读状态', '']
    out.extend('- ' + text for text in data['readingRules'])
    out += ['', '任务状态沿原八状态；工程、实验、数据与外部条件分别记录。来源“未核实”不能改写成“没有数据”。每个原条款的全部条件都须独立签认；当前没有任何条款被本投影宣称整项验收通过。', '',
            '## 已继承的实际证据', '']
    for e in data['evidenceCatalog']:
        target = link(e['id'], e['path']) if 'path' in e else '[' + e['id'] + '](' + e['url'] + ')'
        out.append('- ' + target + '（' + e['kind'] + '）：' + e['summary'])
    out += ['', '## 原80项当前进度', '', '|原项|名称|任务状态|工程|实验|数据|真实外部条件|', '|---|---|---|---|---|---|---|']
    for row in data['items']:
        blocks = '；'.join(b['owner'] + '：' + b['reason'] for b in row['externalBlockers']) or '未登记已证外阻；不得因尚未核实而虚构阻塞'
        out.append('|' + '|'.join(cell(x) for x in [row['originalNumber'], row['title'], row['taskState'], row['engineeringStatus'], row['experimentStatus'], row['dataStatus']['status'], blocks]) + '|')
    out += ['', '## 逐条件、证据、边界与下一可执行动作', '']
    for row in data['items']:
        out += ['### ' + row['originalNumber'] + '　' + row['title'], '',
                '责任：' + row['owner'] + '。当前任务状态：' + row['taskState'] + '；整条未签收。', '',
                '工程：' + row['engineeringStatus'] + '。', '', '实验：' + row['experimentStatus'] + '。', '',
                '数据：' + row['dataStatus']['status'] + '。' + row['dataStatus']['scope'] + '。', '']
        if row['dataStatus']['missing']:
            out.append('已证具体缺项：' + '；'.join(row['dataStatus']['missing']) + '。')
            out.append('')
        out.append('原定验收条件（每项状态是该条件完整验收，不是组件测试状态）：')
        out.append('')
        out.extend('- `' + c['id'] + '` ' + c['requirement'] + '。**' + c['verification'] + '**。' + (('证据：' + '、'.join(c['evidence']) + '；边界：' + c.get('proofLimit', '').rstrip('。') + '。') if c['evidence'] else '') for c in row['acceptanceConditions'])
        out += ['', '可复用资产：' + '；'.join(link(Path(p).name, p) for p in row['sourceAssets']) + '。', '',
                '本项证据索引：' + ('、'.join(row['evidence']) or '尚未绑定逐项实际结果；不把文件存在当验收通过') + '。', '']
        out.extend('- 边界：' + text for text in row['knownLimits'])
        for blocker in row['externalBlockers']:
            out.append('- 外部条件：' + blocker['reason'] + '；责任：' + blocker['owner'] + '；解除：' + blocker['releaseCondition'] + '；仅影响：' + blocker['blocks'] + '。')
        out += ['', '下一可执行：' + row['nextExecutable'], '']
    out += ['## 已定位数据与正在执行的真实日线问题', '']
    for item in data['knownData']:
        counts = ('；原有 ' + str(item['providedBars']) + ' 根') if 'providedBars' in item else ''
        out.append('- **' + item['id'] + '**（' + item['kind'] + '）：' + item['from'] + ' 至 ' + item['through'] + counts + '。' + item['limits'])
        out.append('  来源：' + '；'.join(link(Path(p).name, p) for p in item['paths']) + '。')
    p = data['pendingExperiment']
    out += ['', '当前容量问题：' + p['description'] + '。状态：' + p['status'] + '。', '',
            '预声明参与率0.1%/1%/5%，假设委托1万/10万/100万股，100股整手。', '']
    result = p['results']
    if result is None:
        out.append('结果尚未写入本快照；须取得实际计算和独立复核回执后更新局部进度，不能据一个单股窗口签整条完成。')
    else:
        out += ['实际结果：' + result['interpretation'], '',
                '已有120根原档形成119个提供日期邻接对，9组共1071条模型条件。1071不是独立日期或独立策略效果样本；交易日完整性未认证。', '',
                '|参与率|假设委托股数|日期邻接对|模型全量允许|模型受限|中位允许股数|',
                '|---|---|---|---|---|---|']
        for item in result['cells']:
            out.append('|' + '|'.join(str(x) for x in [str(item['participationPct']) + '%', item['requestedShares'], item['pairs'], item['fullModelRequests'], item['limitedModelRequests'], item['allowedShareQuantiles']['median']]) + '|')
        verified = result['independentVerification']
        out += ['', '独立复核：' + verified['implementation'] + '；主条件' + str(verified['checkedModelRows']) + '行、源比较' + str(verified['checkedSourceComparisonRows']) + '行，差异' + str(verified['mismatchCount']) + '。结果SHA256：`' + verified['resultSha256'] + '`。', '',
                '119个前日样本均缺成交额，标记缺失而非真实零成交。两来源119个对应日期中118个原成交量不同，但本参数条件的数量上界输出差异为0；不能据此认证源独立性、精度或所有差异归因。成熟独立效果样本0，12月日线0。', '',
                '本批详细中文解释、机器结果、独立回执与运行证据见E-CAPACITY-REPORT / RESULT / INDEPENDENT / RUN；QS/D直接复用同一合同及证据，不重复计算或另建正式工作台。']
    out += ['', '## 执行与安全约束', '']
    out.extend('- ' + x for x in data['executionRules'])
    out += ['', '全部继承的安全约束：', '']
    out.extend('- ' + x for x in data['inheritedControls'])
    out += ['', '责任共享：', '']
    out.extend('- ' + owner + '：' + text for owner, text in data['sharedOwners'].items())
    out += ['', '## 维护入口', '',
            '仅检查投影/链接/原分母和阅读表一致性，不执行市场实验或全量回归：', '',
            '```sh', 'python3 V6_BO/docs/validation/digital-twin-20261211/check_acceptance_80.py --check', '```', '',
            '实际实验回执更新JSON后，用同一脚本的 `--write` 重生成中文投影；不得更改原项编号、删除原条件或失败证据。', '']
    return '\n'.join(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--check', action='store_true')
    action.add_argument('--write', action='store_true')
    args = parser.parse_args()
    data = json.loads(DATA.read_text(encoding='utf-8'))
    count = validate(data)
    expected = render(data)
    if args.write:
        DOC.write_text(expected, encoding='utf-8')
    else:
        assert DOC.read_text(encoding='utf-8') == expected, 'Markdown projection drift; update JSON then --write'
    print(json.dumps({'originalItems':80, 'explicitConditions':sum(len(x['acceptanceConditions']) for x in data['items']), 'assetPathsExist':count, 'wholeItemsClaimedAccepted':sum(x['wholeItemAccepted'] for x in data['items']), 'marketComputationsExecutedByThisValidator':0, 'projectionConsistent':True}, ensure_ascii=False))


if __name__ == '__main__':
    main()
