#!/usr/bin/env python3
"""Validate/render the original DTL-80 acceptance projection; no market computation."""
from pathlib import Path
import argparse
import hashlib
import gzip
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
    if data.get('integration1010'):
        record = data['integration1010']
        raw = (REPO / record['receiptPath']).read_bytes()
        assert hashlib.sha256(raw).hexdigest() == record['receiptSha256']
        proof = json.loads(raw)
        assert proof['headTree'] == proof['localMergePreviewTree'] == proof['actualMergedTree']
        assert len(proof['checks']) == 28
        assert all(c['headSha'] == proof['headSha'] and c['status'] == 'completed' and c['conclusion'] == 'success' for c in proof['checks'])
        assert proof['backend']['tests'] == proof['backend']['passed'] == 15331
        assert proof['backend']['failed'] == proof['backend']['cancelled'] == proof['backend']['skipped'] == 0
        assert record['productionDeployed'] is False and record['wholeOriginal80Accepted'] is False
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
            if condition['verification'] == '已验收':
                assert condition['evidence'] and condition.get('proofLimit')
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
    synthetic = data.get('completedSyntheticExperiments')
    if synthetic:
        scan = synthetic['scanPressure']
        manifest = json.loads((REPO / scan['summaryPath']).read_text(encoding='utf-8'))
        assert hashlib.sha256((REPO / scan['summaryPath']).read_bytes()).hexdigest() == scan['summarySha256']
        driver_hash = hashlib.sha256((HERE / 'scan-pressure.cjs').read_bytes()).hexdigest()
        if driver_hash != manifest['plan']['driverSha256']:
            # A later wording-only driver is not the program that produced the old measurements.
            revision = json.loads((HERE / 'scan-pressure-render-revision.json').read_text(encoding='utf-8'))
            preserved = revision['preservedDriver']
            archive = (HERE / preserved['archive']).read_bytes()
            assert hashlib.sha256(archive).hexdigest() == preserved['compressedSha256']
            assert hashlib.sha256(gzip.decompress(archive)).hexdigest() == preserved['uncompressedSha256'] == manifest['plan']['driverSha256']
            assert driver_hash == revision['currentDriver']['sha256']
            assert revision['currentDriver']['runtimeBenchmarkExecuted'] is False
            for name, expected in revision['preservedEvidenceHashes'].items():
                assert hashlib.sha256((HERE / name).read_bytes()).hexdigest() == expected
        assert scan['replication'] == manifest['replication']
        assert len(scan['records']) == len(manifest['records']) == 8
        for projected, recorded in zip(scan['records'], manifest['records']):
            actual = json.loads((REPO / projected['path']).read_text(encoding='utf-8'))
            assert hashlib.sha256((REPO / projected['path']).read_bytes()).hexdigest() == recorded['sha256'] == projected['sha256']
            assert projected['state'] == actual['state'] == recorded['state']
            assert projected['scanElapsedMs'] == actual['metrics']['scanElapsedMs']
            assert projected['sampledMaxRssKiB'] == actual['metrics']['maxRssKiB']
            assert projected['eligible'] == actual['counts']['eligible']
        contamination = synthetic['contamination']
        actual = json.loads((REPO / contamination['resultPath']).read_text(encoding='utf-8'))
        receipt = json.loads((REPO / contamination['runReceiptPath']).read_text(encoding='utf-8'))
        assert hashlib.sha256((REPO / contamination['resultPath']).read_bytes()).hexdigest() == contamination['resultFileSha256'] == receipt['resultFileSha256']
        assert hashlib.sha256((REPO / contamination['runReceiptPath']).read_bytes()).hexdigest() == contamination['runReceiptSha256']
        assert actual['resultSha256'] == contamination['resultBodyFingerprint'] == json.loads(receipt['stdout'])['resultSha256']
        assert len(actual['cases']) == contamination['protocolCases'] == 15
        assert len(actual['unexpectedExceptions']) == contamination['unexpectedExceptions'] == 0
        assert hashlib.sha256((HERE / 'DATA_CONTAMINATION-guarded.md').read_bytes()).hexdigest() == receipt['reportFileSha256']
        revision = json.loads((HERE / 'data-contamination-tool-revision.json').read_text(encoding='utf-8'))
        assert hashlib.sha256((HERE / 'data-contamination-study.cjs').read_bytes()).hexdigest() == revision['currentScriptSha256'] == actual['scriptSha256'] == receipt['scriptSha256']
        archived = (HERE / revision['originalScriptArchive']).read_bytes()
        assert hashlib.sha256(archived).hexdigest() == revision['originalScriptArchiveSha256']
        assert hashlib.sha256(gzip.decompress(archived)).hexdigest() == revision['originalScriptSha256']
        for key, digest in [('oldResultFile', 'oldResultSha256'), ('oldRunReceiptFile', 'oldReceiptSha256')]:
            assert hashlib.sha256((HERE / revision[key]).read_bytes()).hexdigest() == revision[digest]
    descriptive = data.get('completedDescriptiveExperiments')
    if descriptive:
        index = descriptive['indexDivergence']
        actual = json.loads((REPO / index['resultPath']).read_text(encoding='utf-8'))
        independent = json.loads((REPO / index['independentReceiptPath']).read_text(encoding='utf-8'))
        receipt = json.loads((HERE / 'index-divergence-run-receipt.json').read_text(encoding='utf-8'))
        for name, expected in receipt['files'].items():
            assert hashlib.sha256((HERE / name).read_bytes()).hexdigest() == expected
        assert hashlib.sha256((REPO / index['resultPath']).read_bytes()).hexdigest() == index['resultSha256'] == independent['resultSha256']
        assert actual['resultFingerprint'] == index['resultFingerprint'] == independent['resultFingerprint']
        assert index['directionSummary'] == actual['computed']['directionSummary']
        assert index['mismatchCount'] == independent['mismatchCount'] == 0
        assert index['indexDataLayer'] == actual['source']['indices']['dataLayer'] == 'derived-context-not-raw-revalidated'
        assert index['decemberObservations'] == actual['sample']['decemberObservations'] == 0
        assert hashlib.sha256((REPO / actual['method']['reusedHelper']).read_bytes()).hexdigest() == actual['method']['helperSha256']
    version = data.get('versionReconstruction')
    if version:
        receipt = json.loads((REPO / version['receiptPath']).read_text(encoding='utf-8'))
        check = json.loads((REPO / version['checkPath']).read_text(encoding='utf-8'))
        for path_key, hash_key in [('receiptPath', 'receiptSha256'), ('checkPath', 'checkSha256')]:
            assert hashlib.sha256((REPO / version[path_key]).read_bytes()).hexdigest() == version[hash_key]
        for name, expected in check['files'].items():
            assert hashlib.sha256((HERE / name).read_bytes()).hexdigest() == expected
        for key in ['sourceBaseCommit', 'sourceFiles', 'sourceBytes', 'sourceFingerprint']:
            assert version[key] == receipt[key]
        assert check['sourceFingerprint'] == version['sourceFingerprint']
        assert check['exitCode'] == 0 and check['marketComputationsExecuted'] == 0
    golden = data.get('goldenScenarioRegression')
    if golden:
        receipt = json.loads((REPO / golden['receiptPath']).read_text(encoding='utf-8'))
        assert hashlib.sha256((REPO / golden['receiptPath']).read_bytes()).hexdigest() == golden['receiptSha256']
        for key, path in [('test', REPO / golden['testPath']), ('driver', HERE / 'scan-pressure.cjs'), ('testOutput', REPO / golden['outputPath'])]:
            assert hashlib.sha256(path.read_bytes()).hexdigest() == receipt['hashes'][key]
        assert receipt['exitCode'] == 0 and receipt['performanceAssertions'] is False
        assert golden['outputFormat'] == receipt['outputFormat']
        assert 'tests/*.test.js' in (REPO / golden['automaticDiscoveryPath']).read_text(encoding='utf-8')
    archived = data.get('archivedDecisionProjection')
    if archived:
        actual = json.loads((REPO / archived['resultPath']).read_text(encoding='utf-8'))
        receipt = json.loads((REPO / archived['receiptPath']).read_text(encoding='utf-8'))
        for path_key, hash_key in [('resultPath', 'resultSha256'), ('receiptPath', 'receiptSha256')]:
            assert hashlib.sha256((REPO / archived[path_key]).read_bytes()).hexdigest() == archived[hash_key]
        for artifact in receipt['artifacts']:
            assert hashlib.sha256((REPO / artifact['path']).read_bytes()).hexdigest() == artifact['sha256']
        assert actual['method']['scriptSha256'] == hashlib.sha256((HERE / 'archived-decisions.py').read_bytes()).hexdigest()
        source = actual['source']
        compressed = (REPO / source['archivePath']).read_bytes()
        assert hashlib.sha256(compressed).hexdigest() == source['compressedSha256'] == receipt['source']['compressedSha256']
        raw = gzip.decompress(compressed)
        assert len(raw) == source['originalBytes']
        assert hashlib.sha256(raw).hexdigest() == source['uncompressedSha256'] == receipt['source']['uncompressedSha256']
        assert hashlib.sha256((REPO / 'docs/validation/fayo-intelligence-quality-20261130/live-intake/ARCHIVE_INDEX.json').read_bytes()).hexdigest() == source['archiveIndexSha256']
        original = json.loads(raw)['data']
        assert actual['originalConditionRows'] == original['conditions']
        assert source['codeVersion'] == original['codeVersion']
        assert actual['evaluationContinuation']['legacyProtocol'] == original['evaluationProtocol']
        assert archived['conditionCounts'] == actual['conditionCounts']
        assert archived['groups'] == actual['groups']
        assert archived['familyVerdicts'] == [row['verdict'] for row in actual['familyVerdicts']]
        assert archived['fourSampleClasses'] == actual['fourSampleClasses']
        assert archived['legacyHorizons'] == actual['evaluationContinuation']['legacyProtocol']['specification']['horizons']
        assert archived['requiredHorizons'] == actual['evaluationContinuation']['requiredHorizons']
        assert archived['strategyOrMarketRecomputed'] is actual['strategyOrMarketRecomputed'] is False
        assert receipt['exitCode'] == 0
    return len(paths)


def render(data):
    out = ['# DTL 原80项逐条件验收投影', '',
           '本文件与 [acceptance-80.json](acceptance-80.json) 是原完整任务书的可恢复验收投影，唯一认领、最新状态与合并协调仍在 [共享总表 #168](' + data['canonicalLedger'] + ')。不新增专项，不增减80项，不改原182/Radar分母。', '',
           '当前快照：' + data['asOf'] + '；初始工程基线 `' + data['sourceSnapshot'] + '`，各实验准确源码身份以其独立回执为准。后续分支/PR可能继续推进，本文不是实时GitHub状态。', '',
           '## 如何读状态', '']
    out.extend('- ' + text for text in data['readingRules'])
    out += ['', '任务状态沿原八状态；工程、实验、数据与外部条件分别记录。来源“未核实”不能改写成“没有数据”。每个原条款的全部条件都须独立签认；当前没有任何条款被本投影宣称整项验收通过。', '',
            '## 已继承的实际证据', '']
    for e in data['evidenceCatalog']:
        target = link(e['id'], e['path']) if 'path' in e else '[' + e['id'] + '](' + e['url'] + ')'
        out.append('- ' + target + '（' + e['kind'] + '）：' + e['summary'])
    out += ['', '## 原80项当前进度', '', '|原项|名称|任务状态|已验收条件/原条件|工程|实验|数据|真实外部条件|', '|---|---|---|---|---|---|---|---|']
    for row in data['items']:
        blocks = '；'.join(b['owner'] + '：' + b['reason'] for b in row['externalBlockers']) or '未登记已证外阻；不得因尚未核实而虚构阻塞'
        out.append('|' + '|'.join(cell(x) for x in [row['originalNumber'], row['title'], row['taskState'], str(sum(c['verification'] == '已验收' for c in row['acceptanceConditions'])) + '/' + str(len(row['acceptanceConditions'])), row['engineeringStatus'], row['experimentStatus'], row['dataStatus']['status'], blocks]) + '|')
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
    synthetic = data.get('completedSyntheticExperiments')
    if synthetic:
        scan = synthetic['scanPressure']
        out += ['', '## 已实际运行的合成场景（与真实市场样本分开）', '',
                '扫描压力：' + str(scan['completed']) + '个指定case完成，' + str(scan['failed']) + '失败。' + scan['interpretation'], '',
                '|扫描case|证券数|原eligible|扫描毫秒|采样时点以前最大RSS MiB|', '|---|---|---|---|---|']
        for case in scan['records']:
            out.append('|' + '|'.join(str(x) for x in [case['case'], case['n'], case['eligible'], f"{case['scanElapsedMs']:.1f}", f"{case['sampledMaxRssKiB'] / 1024:.1f}"]) + '|')
        contamination = synthetic['contamination']
        out += ['', '污染实验：guarded轮' + str(contamination['protocolCases']) + 'case（1基线+14指定扰动），' + str(contamination['challengedPerturbations']) + '/14至少一层拒绝、当时不可用或零容量；意外异常' + str(contamination['unexpectedExceptions']) + '。唯一未识破的合成例为数值乘100仍称“股”，不宣称真实供应商发生污染。', '',
                contamination['interpretation'], '',
                'guarded结果体指纹：`' + contamination['resultBodyFingerprint'] + '`；旧结果体指纹：`' + contamination['oldRunRetained']['resultBodyFingerprint'] + '`。旧脚本压缩归档、旧结果/回执与新脚本修复说明均绑定hash；本检查只核对已保存证据，不重跑场景。', '',
                '当前已签认明确子条件共' + str(sum(c['verification'] == '已验收' for row in data['items'] for c in row['acceptanceConditions'])) + '个：本批原61的涨/跌模拟、耗时及采样资源检查，以及原64的缺时点/单位/复权/重复证券/价格模拟、原73的既有回归接入；全部452条件保留，整61/64/73及其他整项均未签收。正式策略集中触发、任务积压、旧快照过期和全系统回归场景覆盖仍需补证。']
    descriptive = data.get('completedDescriptiveExperiments')
    if descriptive:
        index = descriptive['indexDivergence']
        direction = index['directionSummary']
        out += ['', '## 两指数与单股的限定日线描述', '',
                index['from'] + '至' + index['through'] + '的119个提供日期邻接对：', '',
                '|描述性条件|次数/119|', '|---|---|',
                '|两指数方向相反|' + str(direction['oppositeIndexDirections']) + '|',
                '|两指数上涨而600000下跌|' + str(direction['bothIndicesUpStockDown']) + '|',
                '|两指数下跌而600000上涨|' + str(direction['bothIndicesDownStockUp']) + '|', '',
                '独立Fraction/Decimal算术复核差异' + str(index['mismatchCount']) + '。' + index['interpretation'] + '12月观测为0，不能补签原09。结果体指纹：`' + index['resultFingerprint'] + '`。', '',
                '逐对变化、27方向格、close与reported一致性以及中文解释见E-INDEX-REPORT/RESULT/INDEPENDENT/RUN；同窗价格变化不是可成交收益。']
    version = data.get('versionReconstruction')
    if version:
        out += ['', '## 本地版本接续与长期边界', '',
                '实际验证本地Git版本`' + version['sourceBaseCommit'] + '`的' + str(version['sourceFiles']) + '个源码文件、' + str(version['sourceBytes']) + '字节，源码指纹：`' + version['sourceFingerprint'] + '`。', '',
                version['interpretation'], '',
                '原压力driver压缩副本与旧manifest匹配，旧8case/summary/报告10份证据保持不变；当前future driver只有说明与测量元数据修订，没有重跑压力，不产生新性能数字。复核入口见E-RUNBOOK和E-VERSION-CHECK。']
    golden = data.get('goldenScenarioRegression')
    if golden:
        out += ['', '## 已进入原自动回归的三个扫描金样本', '',
                '封存up-100/down-100/strict-up-100三个合成小场景已接入原tests/*.test.js发现规则，实际定向' + str(golden['passed']) + '/3通过，失败/取消/跳过均0。' + golden['interpretation'], '',
                '原生Node spec输出及测试/driver/output哈希见E-GOLDEN-RECEIPT；不冒TAP、不冒完整组合CI。每子进程原内核禁网、512MiB old-space和20秒预算；只比较旧输入与业务投影，耗时/RSS不作断言。原73.a只签“接入既有回归”，其他覆盖条件仍保留。']
    archived = data.get('archivedDecisionProjection')
    if archived:
        counts = archived['conditionCounts']
        out += ['', '## 原封存决策解释与不可评价项', '',
                '单次原封存档案保留' + str(counts['rows']) + '行相关条件：pass ' + str(counts['pass']) + '、fail ' + str(counts['fail']) + '、unknown ' + str(counts['unknown']) + '；不是成功选股、失败信号、独立样本或共振票数。四个正式family均unknown，bazi四行均coverageOnly，不能升级正式判定。', '',
                '四类样本全部not-evaluable，sampleCount=null，可用独立成熟效果样本0；当前档案缺完整候选/选择/排除分母及身份绑定的成熟标签与基准，不能补成0失败或0正确拒绝。', '',
                '旧封存期限[1,5,20,60]完整保留，原五期限要求[1,3,5,10,20]另沿既有入口接续；数字交集1/5/20不表示协议、进出场、分母及基准同身份。原codeVersion.commit=null，只保留原源码指纹，未虚构已知Git提交。', '',
                archived['interpretation'] + '实际脚本/结果/原源hash与中文解释见E-ARCHIVED-REPORT/RESULT/RUN；本检查只校验已保存身份和原文，不重新执行投影或市场计算。']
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
    print(json.dumps({'originalItems':80, 'explicitConditions':sum(len(x['acceptanceConditions']) for x in data['items']), 'assetPathsExist':count, 'wholeItemsClaimedAccepted':sum(x['wholeItemAccepted'] for x in data['items']), 'conditionsClaimedAccepted':sum(c['verification'] == '已验收' for x in data['items'] for c in x['acceptanceConditions']), 'marketComputationsExecutedByThisValidator':0, 'projectionConsistent':True}, ensure_ascii=False))


if __name__ == '__main__':
    main()
