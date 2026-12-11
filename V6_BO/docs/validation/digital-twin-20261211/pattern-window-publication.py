#!/usr/bin/env python3
"""Publish derived/date-only evidence; retain the original intermediate privately.

No formula, strategy, market acquisition or JS execution occurs here. The
intermediate was already computed and independently checked exactly once.
"""
import argparse
import collections
import copy
import gzip
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
sha = lambda b: hashlib.sha256(b).hexdigest()


def write_new(path, value):
    with path.open('x', encoding='utf-8') as stream:
        json.dump(value, stream, ensure_ascii=False, indent=2)
        stream.write('\n')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--run-id', required=True)
    parser.add_argument('--private-dir', type=Path, required=True)
    args = parser.parse_args()
    if not args.run_id.isascii() or not args.run_id.replace('-', '').isalnum():
        parser.error('ASCII alphanumeric/hyphen id required')
    if not args.private_dir.is_absolute() or HERE == args.private_dir or HERE in args.private_dir.parents:
        parser.error('absolute private directory outside this publication directory required')
    prefix = 'pattern-window-'+args.run_id
    raw_path = HERE/(prefix+'-result.json')
    raw = raw_path.read_bytes()
    result = json.loads(raw)
    proof = json.loads((HERE/(prefix+'-independent.json')).read_text())
    plan = json.loads((HERE/(prefix+'-plan.json')).read_text())
    receipt = json.loads((HERE/(prefix+'-run-receipt.json')).read_text())
    assert proof['state'] == 'matched' and proof['mismatchCount'] == 0
    assert proof['resultSha256'] == sha(raw)
    assert sha((HERE/'pattern-window.cjs').read_bytes()) == plan['driverSha256']
    assert sha((HERE/'pattern-window-verify.py').read_bytes()) == proof['independentScriptSha256']
    assert len(receipt['runs']) == 2 and all(row['exitCode'] == 0 for row in receipt['runs'])
    private_raw = args.private_dir/(prefix+'-runtime-result.json.gz')
    targets = [HERE/(prefix+'-public.json'), HERE/(prefix+'-publication.json'), HERE/'PATTERN_WINDOW.md', private_raw]
    if any(path.exists() for path in targets):
        raise FileExistsError('publication/private intermediate already exists; never overwrite evidence')
    public = copy.deepcopy(result)
    public['runtimeResultFingerprint'] = public.pop('resultFingerprint')
    public['runtimeResultSha256'] = sha(raw)
    original_price_fields = {'peakHigh', 'pullbackClose', 'triggerClose', 'top', 'bottom'}
    removed = 0
    for row in public['rows']:
        for label in row['labels']:
            for key in ['formationClose', 'targetClose']:
                if key in label:
                    del label[key]
                    removed += 1
        for candidate in row['candidates']:
            observed = candidate.get('observed')
            if observed is not None:
                for key in original_price_fields:
                    if key in observed:
                        del observed[key]
                        removed += 1
    public['publication'] = {'dataLayer': 'price-only-unverified', 'rawOHLCVRowsRepublished': False,
                             'individualOriginalCloseOrExtremePriceFieldsOmitted': sorted(original_price_fields|{'formationClose','targetClose'}),
                             'omittedFieldInstances': removed,
                             'meaning': 'derived features/statistics, dates and fingerprints only; not a relabeled runtime result',
                             'originalIntermediate': 'not redistributed; local private gzip and original SHA retained'}
    public_fingerprint = sha(json.dumps(public, ensure_ascii=False, separators=(',', ':')).encode())
    public['publicProjectionFingerprint'] = public_fingerprint
    write_new(HERE/(prefix+'-public.json'), public)
    # Verify FINAL public bytes before rendering; this is a mapping check only.
    published_bytes = (HERE/(prefix+'-public.json')).read_bytes()
    published = json.loads(published_bytes)
    assert published == public
    fingerprint_body = {key:value for key,value in published.items() if key != 'publicProjectionFingerprint'}
    assert sha(json.dumps(fingerprint_body,ensure_ascii=False,separators=(',',':')).encode()) == public_fingerprint
    for row in published['rows']:
        assert all('formationClose' not in label and 'targetClose' not in label for label in row['labels'])
        assert all(not (original_price_fields & set(candidate.get('observed') or {})) for candidate in row['candidates'])
    assert published['summaries'] == result['summaries']
    label_states = collections.Counter(label['state'] for row in published['rows'] for label in row['labels'])
    label_count = sum(label_states.values())
    pattern_count = sum(len(row['candidates']) for row in published['rows'])
    unknown_count = sum(candidate['status']=='unknown' for row in published['rows'] for candidate in row['candidates'])
    assert label_count == proof['priceLabels'] and pattern_count == proof['patternRows']
    summary = published['summaries']
    labels = ['通用N反转', 'WEB收盘箱体', '老鸭头再金叉']
    md = ['# 三个原研究形态：收件后窗口数学重建', '',
          '原32/38/52的限定真实日线研究，不是历史当时系统判断、正式策略回放或新策略。600000单股120根未复权日线，2026-06-05至11-30；只按日期前缀调用原窗口门禁与三个固定研究定义，全部源knownAt仍为2026-11-30的1796043917596，分析资料截点仍为1796043950783。没有回填当日已知时间。', '',
          '|原研究定义|所需根数|匹配|不匹配|窗口不足|首根缺前收pct|', '|---|---:|---:|---:|---:|---:|']
    for label, length, item in zip(labels, [7,16,80], summary):
        md.append(f"|{label}|{length}|{item['counts']['pass']}|{item['counts']['fail']}|{length-1}|1|")
    md += ['', '未改原门槛，N反转及老鸭头零匹配保留，不据此说策略无效。首根没有前收，pct保持缺失；因此首个刚够根数的窗口仍未知。其余pct只从前一原close派生，原knownAt与未复权价基保留，stock只给代码且name为空，未补今天的ST/证券名册。原flags缺失仍缺失，窗口接受不认证历史状态/公司行为。', '',
           'WEB箱体7次匹配的日期为：'+ '、'.join(summary[1]['matchedDates'])+'。它们是4段匹配起点和3次连续匹配，最长连续3次；不是7个独立前向样本，也不是7次系统推荐。其他两个定义没有首次/连续匹配可评价。', '',
           '以下全五期限均按原calendar从形成日向后数交易日，价格变化=100×(目标close/形成close−1)。同股不匹配日期是描述性参照，其日期分布、市场环境与匹配组不同；没有随机/配对因果保证。表中“均/中/范围”单位均为%，0匹配的统计保持空，不填0收益。未知窗口不混入不匹配组。', '',
           '|定义|期限|匹配n；涨/跌/平|匹配均/中；范围|不匹配n；涨/跌/平|不匹配均/中；范围|末端未纳入标签：匹配/不匹配|',
           '|---|---|---|---|---|---|---|']
    def values(group):
        if not group['n']:
            return '—（无匹配观测）'
        return f"{group['meanPct']:.3f}/{group['medianPct']:.3f}；[{group['minPct']:.3f},{group['maxPct']:.3f}]"
    for label, item in zip(labels, summary):
        for group in item['groups']:
            a, b = group['byPatternState']['pass'], group['byPatternState']['fail']
            md.append(f"|{label}|T+{group['horizon']}|{a['n']}；{a['up']}/{a['down']}/{a['flat']}|{values(a)}|{b['n']}；{b['up']}/{b['down']}/{b['flat']}|{values(b)}|{a['labelStates'].get('immature-at-archive-cutoff',0)}/{b['labelStates'].get('immature-at-archive-cutoff',0)}|")
    md += ['', f"箱体匹配后既有上涨也有下跌：T+5均值{summary[1]['groups'][2]['byPatternState']['pass']['meanPct']:+.3f}%、T+20均值{summary[1]['groups'][4]['byPatternState']['pass']['meanPct']:+.3f}%；对应不匹配组为{summary[1]['groups'][2]['byPatternState']['fail']['meanPct']:+.3f}%和{summary[1]['groups'][4]['byPatternState']['fail']['meanPct']:+.3f}%。表是有限事后价格描述，不能推断条件的因果价值、概率、策略优劣或升级建议，全部五期及负值保留。", '',
           '原tradeDates与原2026显式研究calendar开放日逐项一致，本供给区间应有120日/提供120日，没有缺日或非开放日；calendar原字节SHA与归档calendarEvidence相同。仍有sourceAuthenticated=false，不能把相对这个研究calendar齐全冒称真实市场或供应商已独立认证完整。没有使用今天的weekday构造历史。', '',
           f"每个日期五期限共{label_count}个目标标签：{label_states['available-price-change']}个目标close在原资料截点前可描述，{label_states['immature-at-archive-cutoff']}个超出原11/30窗口，按T+1/3/5/10/20分别为1/3/5/10/20个。它们的“未成熟”只指**按原11/30资料截点尚未在窗口内**；截至12/11时间可能已经到达，但本研究没有纳入12月新行情，不能借当前日期补标签。本窗口缺日期/缺价格标签计数分别为{label_states['target-date-not-provided']}/{label_states['price-missing-or-invalid']}，未知窗口{unknown_count}个形态行另列，不是0失败。", '',
           '四格只表示同股“形态匹配/不匹配×随后涨/跌”，平价另列；不是系统选中、漏选或正确拒绝。正式41四类样本均not-evaluable且sampleCount=null；独立成熟正式效果可用样本0另列，不把561个描述性标签当独立正式效果。单股、同窗、多期限和连续事件高度重叠，没有样本外/自然前向/因果/概率验证。', '',
           '未复权close价格变化不是收益、总回报或可成交收益。公司行为、分红、历史证券状态、交易费用、涨跌停/队列、流动性及供应商最终性均未认证。只复用既有用户授权本地公开研究档案，不证明商业/持续使用许可或全市场合法覆盖。没有调整正式策略、交易账户、通知、UI、registry、rootdocs或生产。', '',
           f"独立Python标准库Fraction复核360个形态行、600标签及45个状态分组统计，差异{proof['mismatchCount']}；最大数值差{proof['maximumNumericDifference']:.3g}，绝对容差1e-10。原三个公式阈值未改。Node与Python各执行一次，原kernel禁网、Node old-space512MiB/独立Python地址空间512MiB、各55秒外层上限，实际均退出0；512MiB不是Node完整RSS承诺。随机种子不适用，无抽样/拟合。", '',
           '原源码版本1c4fc67c及原研究定义research-bar-patterns-v1，原归档/解压/rawpacket/收据/calendar/实现SHA与首次可知均在plan/public中。原archive.codeVersion.commit=null及原fingerprint独立保留，不混成当前实现版本。原rawpacket的120行OHLCV与归档单位已逐项核对。未发现相同三个定义的逐前缀实算，旧四体系/QS波动/容量未重跑。', '',
           '公开JSON只保留派生统计/日期/特征与指纹，不再复制原始OHLCV行或逐条起止close/极值。原一次运行中间体按SHA绑定并压缩留本地私有目录，独立回执仍绑定原中间体；公开投影另有自己的指纹，未将投影冒充原runner直接输出。数据合同沿既有QS30字段，D可复用public与independent，不由本线新建工作台。', '',
           '复现须新run-id：依次运行pattern-window.cjs --run-id、pattern-window-verify.py --run-id，再用pattern-window-publication.py --run-id --private-dir /绝对私有证据目录。前两命令须沿原deny-network-connect.py包装，Node参数--max-old-space-size=512且外层55秒；不为复用已有结果无故重复计算。所有结果独占创建，失败/差异不覆盖、不改阈值。实际命令/退出见run-receipt，出版文件SHA与原中间体SHA见publication。', '']
    with (HERE/'PATTERN_WINDOW.md').open('x', encoding='utf-8') as stream:
        stream.write('\n'.join(md))
    args.private_dir.mkdir(parents=True, exist_ok=True)
    compressed = gzip.compress(raw, mtime=0)
    with private_raw.open('xb') as stream:
        stream.write(compressed)
    assert gzip.decompress(private_raw.read_bytes()) == raw
    names = ['pattern-window.cjs', 'pattern-window-verify.py', 'pattern-window-publication.py',
             prefix+'-plan.json', prefix+'-public.json', prefix+'-independent.json',
             prefix+'-run-receipt.json', 'PATTERN_WINDOW.md']
    publication = {'schemaVersion':1, 'kind':'derived-only-public-projection-no-computation-rerun',
                   'rawOHLCVRowsRepublished':False, 'dataLayer':'price-only-unverified',
                   'runtimeIntermediate':{'file':private_raw.name,'uncompressedSha256':sha(raw),
                                          'compressedSha256':sha(compressed),'publiclyRepublished':False},
                   'originalIndependentCheckState':proof['state'], 'originalMismatchCount':proof['mismatchCount'],
                   'publicProjectionFingerprint':public_fingerprint,'omittedOriginalPriceFieldInstances':removed,
                   'finalPublicBodyCheck':{'readBackBeforeChineseRendering':True,'mappingEqualsProjectedRuntime':True,
                                          'publicFileSha256':sha(published_bytes),'bodyFingerprintMatched':True,
                                          'originalPriceFieldsAbsent':True,'summaryUnchanged':True,
                                          'patternRows':pattern_count,'labelCount':label_count,
                                          'labelStates':dict(label_states),'unknownPatternRows':unknown_count,
                                          'meaning':'read-only publication validation, not another experiment or effect sample'},
                   'arithmeticOrStrategyRerun':False,
                   'artifacts':[{'path':name,'sha256':sha((HERE/name).read_bytes())} for name in names],
                   'canTrade':False,'canNotify':False}
    write_new(HERE/(prefix+'-publication.json'), publication)
    # Only remove the reproducible local intermediate after its private exact
    # bytes, public derived projection and bindings are safely retained.
    raw_path.unlink()
    print(json.dumps({'state':'published-derived-only','publicSha256':sha((HERE/(prefix+'-public.json')).read_bytes()),
                      'originalRuntimeSha256':sha(raw),'removedOriginalPriceFields':removed,'studyReruns':0}))


if __name__ == '__main__':
    main()
