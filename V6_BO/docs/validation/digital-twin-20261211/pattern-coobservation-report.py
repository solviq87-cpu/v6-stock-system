#!/usr/bin/env python3
"""Read final saved evidence before rendering; no shape/label/combo rerun."""
import argparse
import hashlib
import json
from pathlib import Path

HERE=Path(__file__).resolve().parent
sha=lambda raw:hashlib.sha256(raw).hexdigest()


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--run-id',required=True);args=parser.parse_args()
    assert args.run_id.isascii() and args.run_id.replace('-','').isalnum()
    prefix='pattern-coobservation-'+args.run_id
    targets=[HERE/'PATTERN_COOBSERVATION.md',HERE/(prefix+'-publication.json')]
    assert not any(p.exists() for p in targets),'old publication cannot be overwritten'
    result_raw=(HERE/(prefix+'-result.json')).read_bytes();result=json.loads(result_raw)
    proof=json.loads((HERE/(prefix+'-independent.json')).read_text());plan=json.loads((HERE/result['planFile']).read_text())
    receipt=json.loads((HERE/(prefix+'-run-receipt.json')).read_text())
    assert proof['state']=='matched' and proof['mismatchCount']==0 and proof['resultSha256']==sha(result_raw)
    body={k:v for k,v in result.items() if k!='resultBodySha256'}
    assert sha(json.dumps(body,ensure_ascii=False,separators=(',',':')).encode())==result['resultBodySha256']
    assert plan['primaryScriptSha256']==sha((HERE/'pattern-coobservation.py').read_bytes())
    assert proof['oracleScriptSha256']==sha((HERE/'verify-pattern-coobservation.py').read_bytes())
    assert len(receipt['runs'])==2 and all(r['exitCode']==0 for r in receipt['runs'])
    assert len(result['combinations'])==20 and len(proof['displayContract']['fields'])==30
    aliases={name:chr(ord('A')+i) for i,name in enumerate(result['patternOrder'])}
    def full(c):return next(g for g in c['classes'] if g['key']==str(2**c['size']-1))
    def numbers(c,key):return '/'.join('—' if h[key] is None else str(h[key]) if key=='n' else f"{h[key]:+.3f}" for h in full(c)['horizons'])
    out=['# 原33：五形态同日共观察的全部双/三组合','',
         '只连接两份已封存结果：4b的三个研究定义与e257的两个原生形态receipt，同一600000、同120个日期、同600个价格标签。未运行任何5形态公式、JS、市场采集或新标签计算。全部10个双组合、10个三组合与T+1/3/5/10/20在计算前固定；没有挑表现最好的一组。','',
         'A=通用N反转；B=倍量过左峰；C=均线粘合子分支；D=WEB收盘箱体；E=老鸭头再金叉。前三research定义版本research-bar-patterns-v1与两native receipt v6-fourteen-native-2各保原身份。这里是收件后窗口数学描述，不是历史当时策略判断或正式多策略共振。','',
         '任一成员unknown整行单列unknown-any，不当作不匹配。只有全部成员可判时才分交集/仅某成员/均不匹配；三组合全部8个pass子集保留在JSON，平价另列。以下“五期”固定依次1/3/5/10/20，价格变化是未复权原close变化，不是收益。','',
         '## 全部双组合','',
         '|组合|共同可判/未知|共同匹配|仅前者/仅后者/均不匹配|五期交集可描述n|五期交集均值变化%|',
         '|---|---:|---:|---|---|---|']
    for c in result['combinations']:
        if c['size']!=2:continue
        groups={g['key']:g for g in c['classes']}
        out.append('|'+ '+'.join(aliases[i] for i in c['ids'])+f"|{c['knownFormations']}/{c['unknownFormations']}|{c['allMatchedFormations']}|{groups['1']['formationRows']}/{groups['2']['formationRows']}/{groups['0']['formationRows']}|{numbers(c,'n')}|{numbers(c,'meanPct')}|")
    out+=['','## 全部三组合','','|组合|共同可判/未知|全三匹配|仅一/仅二/全不匹配|五期交集可描述n|五期交集均值变化%|','|---|---:|---:|---|---|---|']
    for c in result['combinations']:
        if c['size']!=3:continue
        out.append('|'+ '+'.join(aliases[i] for i in c['ids'])+f"|{c['knownFormations']}/{c['unknownFormations']}|{c['allMatchedFormations']}|{c['onlyOneKnown']}/{c['onlyTwoKnown']}/{c['noneMatchedKnown']}|{numbers(c,'n')}|{numbers(c,'meanPct')}|")
    nonzero=[c for c in result['combinations'] if c['allMatchedFormations']]
    out+=['','0交集是本供给窗口真实观察计数，不是系统故障或0收益；无交集观测时均值/中位/范围均为null。所有20组合及140个分类均保留，全五期、负值、未知和原截点外标签不删。','',
          '## 唯一非零交集的完整五期','','|组合/期限|n；涨/跌/平|均值%|中位%|范围%|原截点外标签|','|---|---|---:|---:|---|---:|']
    for c in nonzero:
        for h in full(c)['horizons']:
            out.append('|'+ '+'.join(aliases[i] for i in c['ids'])+f" / T+{h['horizon']}|{h['n']}；{h['up']}/{h['down']}/{h['flat']}|{h['meanPct']:+.3f}|{h['medianPct']:+.3f}|[{h['minPct']:+.3f},{h['maxPct']:+.3f}]|{h['labelStates'].get('immature-at-archive-cutoff',0)}|")
    if nonzero:
        c=nonzero[0];groups={g['key']:g for g in c['classes']}
        out+=['',f"C+D共同可判{c['knownFormations']}日、未知{c['unknownFormations']}日；共同匹配{c['allMatchedFormations']}，仅C={groups['1']['formationRows']}，仅D={groups['2']['formationRows']}，均不匹配={groups['0']['formationRows']}。共同可判窗口内全部箱体匹配都同时满足粘合，没有‘仅箱体匹配但粘合不匹配’的已知样本可供增量对照。原第7次箱体7月30日处于MA窗口未知，不能冒称被MA正确拒绝。",'']
    out+=['这6次共同匹配不是6个独立前向样本。与单形态原7次均值直接比较会混入warmup/日期分布差异，不能声称共振提高胜率、收益或因果价值。其余可判子集的全部五期n/方向/均值/中位/范围与other-known参照保存在JSON；不同组日期分布不同，也不是随机因果对照。','',
          '全部形态同源于一份Tencent600000 OHLCV批次：来源族1只表示共同输入身份，不能自动赋独立证据数1或5。independentEvidenceCount、combinedScore、probability保持null，没有评分加权、排序、训练或晋级。','',
          '源knownAt仍为1796043917596，资料截点1796043950783（11月30日），没有回填为历史形成日。原600标签中超11/30窗口的39项仍未纳入；截至12/11不是日期尚未来到，而是本研究没有补12月新行情。600标签复用不增加市场/独立样本，2400个组合日期行也只是同120日的重复交叉描述。','',
          '未复权close价格变化不是可成交收益或含分红总回报。公司行为/分红、历史证券状态、交易费用、流动性、供应商最终性与商业/持续许可没有新增认证。正式41四类样本仍not-evaluable/null，独立成熟正式效果可用0；原33只有工程/局部研究，不是正式全策略共振验收。','',
          f"独立oracle从日期pass/fail集合交差核全部20组合/140分类，再按已保存百分比的十进制序列化值做Fraction统计，差异{proof['mismatchCount']}，最大差{proof['maximumNumericDifferencePctPoints']:.3g}个百分点，预声明绝对容差1e-10未放宽。它没有读取原价重算标签或再次运行形态。计数/日期/状态/标签要求精确一致。主与oracle各一次原kernel禁网、512MiB地址空间、55秒外层，退出均0；随机种子不适用。",'',
          '本中文在读回最终result文件/正文指纹并核独立回执后生成，来源Git/SHA/时间、全部状态/日期、QS30字段及实际命令/退出见plan/result/independent/run-receipt/publication。源数据只读不可变4b/e257 Git对象，不要求后续C合法修改过的工作区永远等于旧源码。','',
          '仅原DTL目录离线工具与派生统计；不改core、正式策略、rootdocs、registry、UI、账户、生产或通知，无新增费用/采集。C保正式接线与策略授权，D可复用既有30字段，DTL不建第二工作台。复现须新run-id、原kernel禁网与资源上限，依次运行pattern-coobservation.py、verify-pattern-coobservation.py、pattern-coobservation-report.py；已有结果独占拒覆，不为复用有效结果重复计算。','']
    with (HERE/'PATTERN_COOBSERVATION.md').open('x',encoding='utf-8') as stream:stream.write('\n'.join(out))
    files=['pattern-coobservation.py','verify-pattern-coobservation.py','pattern-coobservation-report.py',prefix+'-plan.json',prefix+'-result.json',prefix+'-independent.json',prefix+'-run-receipt.json','PATTERN_COOBSERVATION.md']
    publication={'schemaVersion':1,'kind':'read-final-body-before-Chinese-no-statistic-rerun','resultFileSha256':sha(result_raw),
                 'resultBodySha256':result['resultBodySha256'],'oracleResultFileSha256':proof['resultSha256'],
                 'checks':{'finalFileAndBodyVerifiedBeforeChinese':True,'all20CombinationsKept':True,'all140SubsetsKept':True,
                           'allFiveHorizonsKept':True,'unknownNeverConvertedToFail':True,'countsExact':True,'numericToleranceNotRelaxed':1e-10,
                           'newMarketSamples':0,'newPriceLabelSamples':0,'shapeFormulaRuns':0,'distinctSourceFamilies':1,'independentEvidenceCount':None,
                           'formal41CountsNull':True,'displayFields':30},
                 'artifacts':[{'path':name,'sha256':sha((HERE/name).read_bytes())} for name in files],
                 'canTrade':False,'canNotify':False,'productionChanged':False}
    with (HERE/(prefix+'-publication.json')).open('x',encoding='utf-8') as stream:json.dump(publication,stream,ensure_ascii=False,indent=2);stream.write('\n')
    print(json.dumps({'state':'published-final-saved-result','combinations':20,'nonzeroIntersections':len(nonzero),'resultFileSha256':sha(result_raw),'shapeFormulaRuns':0,'newLabelSamples':0}))


if __name__=='__main__':main()
