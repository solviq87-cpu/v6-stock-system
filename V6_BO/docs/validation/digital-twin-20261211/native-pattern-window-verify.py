#!/usr/bin/env python3
"""Two native fixed formulas/labels/statistics, independently using Fraction.

The prior pure statistics helper is reused; its main/three shape formulas are
not called. No JS, queue, acquisition or formal strategy execution here.
"""
import argparse
import collections
from decimal import Decimal
from fractions import Fraction as F
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
sha=lambda raw:hashlib.sha256(raw).hexdigest()
HS=[1,3,5,10,20]
IDS=['fourteen/volume-left-peak','fourteen/ma-glue-break']


def store(path,value):
    with path.open('x',encoding='utf-8') as stream:
        json.dump(value,stream,ensure_ascii=False,indent=2);stream.write('\n')


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--run-id',required=True);args=parser.parse_args()
    assert args.run_id.isascii() and args.run_id.replace('-','').isalnum()
    prefix='native-pattern-window-'+args.run_id
    raw=(HERE/(prefix+'-result.json')).read_bytes();result=json.loads(raw)
    plan=json.loads((HERE/result['planFile']).read_text())
    assert sha((HERE/result['planFile']).read_bytes())==result['planSha256']
    assert sha((HERE/'native-pattern-window.cjs').read_bytes())==plan['driverSha256']
    for source in plan['sources']:assert sha((ROOT/source['path']).read_bytes())==source['sha256']
    src=ROOT/'docs/validation/fayo-intelligence-quality-20261130/live-intake'
    archive=json.loads(gzip.decompress((src/'archive/000001.json.gz').read_bytes()),parse_float=Decimal)['data']
    bars=[{k:F(v) if k in ['open','high','low','close','volume'] else v for k,v in b.items()} for b in archive['bars']]
    prior=json.loads((HERE/'pattern-window-baseline-public.json').read_text())
    sessions=[s['date'] for s in json.loads((ROOT/'V6_BO/config/research-calendar-2026.json').read_text())['sessions'] if s['open']]
    assert sessions==archive['tradeDates'] and [d for d in sessions if bars[0]['date']<=d<=bars[-1]['date']]==[b['date'] for b in bars]
    assert len(result['rows'])==len(bars)==120 and len(result['summaries'])==2
    assert all(b['knownAt']==1796043917596<=archive['asOf'] for b in bars)
    helper=HERE/'pattern-window-verify.py';spec=importlib.util.spec_from_file_location('prior_pure_stats',helper)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    mismatch=[];max_error=0.0
    def equal(actual,expected,where):
        nonlocal max_error
        if isinstance(expected,F):
            error=abs(actual-float(expected)) if isinstance(actual,(int,float)) and not isinstance(actual,bool) else float('inf')
            max_error=max(max_error,error);good=error<=1e-10
        else:good=actual==expected
        if not good:mismatch.append({'where':where,'actual':actual,'expected':str(expected) if isinstance(expected,F) else expected})
    states=[[],[]];label_rows=[]
    bydate={b['date']:b for b in bars}
    for i,(bar,row,old) in enumerate(zip(bars,result['rows'],prior['rows'])):
        equal(row['date'],bar['date'],f'date/{i}');equal(row['labels'],old['labels'],f'exact-label-reuse/{i}')
        # Original window61||60: prefix60 fails because its first pct is missing;
        # prefix61 falls back to60, then prefix62 onward supplies61 valid bars.
        input_count=61 if i>=61 else 60 if i==60 else 0
        equal(row['inputWindowBars'],input_count,f'window/{i}')
        for j,candidate in enumerate(row['patterns']):
            equal(candidate['id'],IDS[j],f'id/{i}/{j}')
            required=[61,60][j]
            if input_count<required:
                state='unknown';observed={'volumeRatio':None} if j==0 else {'ma5':None,'ma10':None,'ma20':None,'spreadPct':None}
                gate='prefix-insufficient' if i+1<required else 'required-pct-missing' if i+1==required else 'window-or-formula-unavailable'
            elif j==0:
                ratio=bar['volume']/bars[i-1]['volume']
                high=max(b['high'] for b in bars[i-60:i])
                state='pass' if ratio>=F('1.8') and bar['close']>high else 'fail'
                observed={'volumeRatio':ratio};gate='accepted-supplied-price-window'
            else:
                means={f'ma{n}':sum((b['close'] for b in bars[i-n+1:i+1]),F())/n for n in [5,10,20]}
                low,high=min(means.values()),max(means.values());spread=(high-low)/low*100
                state='pass' if spread<F(5) and bar['close']>high else 'fail'
                observed={**means,'spreadPct':spread};gate='accepted-supplied-price-window'
            equal(candidate['status'],state,f'formula/{i}/{j}');equal(candidate['windowGateState'],gate,f'gate/{i}/{j}')
            for key,value in observed.items():equal(candidate['observed'].get(key),value,f'observed/{i}/{j}/{key}')
            states[j].append(state)
        checked=[]
        for h,label in zip(HS,row['labels']):
            target=sessions[sessions.index(bar['date'])+h]
            status='immature-at-archive-cutoff' if target>'2026-11-30' else 'available-price-change'
            change=None if status!='available-price-change' else (bydate[target]['close']/bar['close']-1)*100
            equal(label['targetDate'],target,f'target/{i}/{h}');equal(label['state'],status,f'maturity/{i}/{h}')
            equal(label['priceChangePct'],change,f'close-change/{i}/{h}');checked.append((status,change))
        label_rows.append(checked)
    cross=[]
    for j,item in enumerate(result['summaries']):
        counts=collections.Counter(states[j]);matched=[row['date'] for row,state in zip(result['rows'],states[j]) if state=='pass']
        for status in ['pass','fail','unknown']:equal(item['counts'][status],counts[status],f'counts/{j}/{status}')
        equal(item['matchedDates'],matched,f'matched-dates/{j}')
        starts=sum(s=='pass' and (i==0 or states[j][i-1]!='pass') for i,s in enumerate(states[j]))
        continued=sum(s=='pass' and i>0 and states[j][i-1]=='pass' for i,s in enumerate(states[j]))
        longest=run=0
        for s in states[j]:run=run+1 if s=='pass' else 0;longest=max(longest,run)
        for key,value in [('matchEpisodeStarts',starts),('continuingMatches',continued),('longestConsecutiveRun',longest),('firstMatchedDate',matched[0] if matched else None)]:equal(item['repeatedMatching'][key],value,f'repeated/{j}/{key}')
        for hi,group in enumerate(item['groups']):
            for status,observed in group['byPatternState'].items():
                selected=[labels[hi] for labels,s in zip(label_rows,states[j]) if s==status]
                equal(observed['formationRows'],len(selected),f'formations/{j}/{hi}/{status}')
                equal(observed['labelStates'],dict(collections.Counter(s for s,_ in selected)),f'label-counts/{j}/{hi}/{status}')
                for key,value in module.statistics([v for s,v in selected if s=='available-price-change']).items():equal(observed[key],value,f'stats/{j}/{hi}/{status}/{key}')
            g=group['byPatternState'];cross.append({'id':item['id'],'horizon':HS[hi],'matchedUp':g['pass']['up'],'matchedDown':g['pass']['down'],'notMatchedUp':g['fail']['up'],'notMatchedDown':g['fail']['down'],'matchedFlat':g['pass']['flat'],'notMatchedFlat':g['fail']['flat'],'formal41Sample':False})
    contract=json.loads((HERE/'capacity-result.json').read_text())['displayContract']
    values=[plan['version'],'两原生形态逐前缀数学描述，不评价正式策略','600000同120根；两原receipt',plan['sources'],result['input'],
            '原knownAt=1796043917596；post-receipt计算','同股、同窗、重叠；非全市/独立前向样本',{'providedSessions':120,'fullUniverse':None},
            {'formations':120,'consumedPatternRows':240,'labelsReused':600},result['summaries'],'不足/首pct缺/原截点外标签分列',
            '历史名称/ST/限幅身份、公司行为、费用、流动性未知',plan['volumeFormula']+'; '+plan['glueFormula'],plan,
            '同股不匹配日期；分布不同、非因果对照',{'version':'v6-fourteen-native-2','sourceCommit':plan['sourceCommit']},result['summaries'],
            '全五期限方向/均值/中位/范围，未复权价格变化','无独立效果区间/概率/排名/优化认证',
            '原archive/raw/receipt/4b labels/实现hash，独立Fraction核对',result['limitations'],result['remainingPattern'],
            {'state':'not-evaluable','value':None},{'state':'not-evaluable','value':None},
            '只保留匹配/不匹配/未知及后续价格，不冒系统选中/漏选','原32/38/52有限研究与QS/D复用','正式41/策略升级/真实收益',
            result['limitations'],'合法历史身份与独立自然成熟正式样本由原owner接续','v1原默认5/1.8，未覆盖旧证据/重跑原三研究定义']
    assert len(values)==30
    display={'version':contract['version'],'adaptation':plan['version'],'sourceContract':contract['sourceContract'],
             'fields':[{**row,'state':'not-applicable' if row['field'] in [23,24] else 'missing' if row['field'] in [12,22] else 'sample-insufficient' if row['field']==19 else 'observed','value':value} for row,value in zip(contract['fields'],values)]}
    proof={'schemaVersion':1,'state':'matched' if not mismatch else 'failed-preserved','mismatchCount':len(mismatch),'mismatches':mismatch,
           'maximumNumericDifference':max_error,'absoluteTolerance':1e-10,'resultSha256':sha(raw),'independentScriptSha256':sha(Path(__file__).read_bytes()),
           'pureStatisticsHelperSha256':sha(helper.read_bytes()),'patternRowsChecked':240,'existingPriceLabelsRechecked':600,'newPriceLabelSamples':0,
           'crossTabs':cross,'displayContract':display,'independentMatureFormalEffectSamples':0,'formalFourSampleClasses':result['formalFourSampleClasses'],
           'remainingStrongTrend':result['remainingPattern'],'oldThreeResearchFormulasExecuted':False,'canTrade':False,'canNotify':False}
    store(HERE/(prefix+'-independent.json'),proof)
    if mismatch:print(json.dumps({'state':proof['state'],'mismatches':len(mismatch)}));return 1
    # Render only after re-reading the final public derived result and its hash.
    final=json.loads((HERE/(prefix+'-result.json')).read_text());assert final==result and sha((HERE/(prefix+'-result.json')).read_bytes())==proof['resultSha256']
    labels=['倍量过左峰','均线粘合突破子分支'];out=['# 两项原生形态：原32/38/52有限日线接续','',
     '600000原120根，2026-06-05至11-30。仅收件后的逐前缀数学描述；knownAt仍为11/30的1796043917596，资料截点仍1796043950783。复用4b公开600个五期限价格标签，没有重跑原三research定义或旧四体系。不是历史当时推荐或交易。','',
     '原默认glueSpread=5、volRatio=1.8；倍量=当日量/前日量≥1.8且close严格高于不含当前的前60日high；粘合=MA5/10/20离散度严格小于5%且close严格高于三均线最大值，只消费group3的glueBreak，不用多头/上升通道分支补票。','',
     '直接复用evaluateOne(includePatternEvidence:true)。函数顺带计算原14条件，但只取两receipt，整体verdict、分数、其他条件/分支都不作为研究样本。没有调用完整Radar捕获或projectNativeTechnicalPatterns，因此没有顺算另外三research定义。','',
     '|形态|匹配|不匹配|未知|匹配段起点/持续/最长连续|','|---|---:|---:|---:|---|']
    for label,item in zip(labels,final['summaries']):
        r=item['repeatedMatching'];out.append(f"|{label}|{item['counts']['pass']}|{item['counts']['fail']}|{item['counts']['unknown']}|{r['matchEpisodeStarts']}/{r['continuingMatches']}/{r['longestConsecutiveRun']}|")
    out+=['','window61||window60||[]严格沿原gate：刚够60根时首pct仍缺，不能填0；61根前缀退到后60根，62根起才有完整61根。未知不算未匹配/失败。日期与原研究calendar同窗完整，不证明供应商认证或历史交易状态完整。','',
          '|形态|期限|匹配n；涨/跌/平|均/中；范围%|不匹配n；涨/跌/平|均/中；范围%|原截点后未纳入标签(匹配/不匹配)|','|---|---|---|---|---|---|---|']
    def fmt(g):return '—（无观测）' if not g['n'] else f"{g['meanPct']:.3f}/{g['medianPct']:.3f}；[{g['minPct']:.3f},{g['maxPct']:.3f}]"
    for label,item in zip(labels,final['summaries']):
        for group in item['groups']:
            a,b=group['byPatternState']['pass'],group['byPatternState']['fail'];out.append(f"|{label}|T+{group['horizon']}|{a['n']}；{a['up']}/{a['down']}/{a['flat']}|{fmt(a)}|{b['n']}；{b['up']}/{b['down']}/{b['flat']}|{fmt(b)}|{a['labelStates'].get('immature-at-archive-cutoff',0)}/{b['labelStates'].get('immature-at-archive-cutoff',0)}|")
    out+=['','所有五期、零命中和负值保留；均/中指算术均值/中位数，范围是最小/最大。标签用原calendar数交易日，100×(端点close/形成close−1)；无新价格标签样本。原600标签561在截点前、39超原11/30窗口；截至12/11并非时间还没到，而是没有纳入12月行情。','',
     '以上是同股形态状态与后续方向交叉表，平价另列；不是系统成功、信号失败、漏选、正确拒绝。正式41四类仍not-evaluable/null；正式独立成熟效果可用0。单股/同窗/重叠期限与连续形态高度相关，不作因果、概率、排名、衰减或正式优化判断。','',
     '未复权收盘价格变化不等于可成交收益或含分红总回报。费用、公司行为/分红、历史ST/停牌/限幅、盘口/流动性及供应商最终性不认证。stock只代码/name空；原六目标剩余强势趋势原gate需要历史名称/限幅身份，保留单项not-evaluable、sampleCount=null，不拿今天名称补。其他可算条款不因它停止。','',
     f"独立Python标准库Fraction核两公式240行、原600标签及30组状态统计，差异{len(mismatch)}，最大数值差{max_error:.3g}（绝对容差1e-10）。Node与独立核验各一次；公开结果不含原OHLCV或逐条close/priorHigh，只留派生值/日期/指纹。先读回最终正文再生成本中文，原归档/raw/收据/源码/4b标签与运行/产物SHA见plan、run-receipt和publication；30字段在independent。",'',
     '原32仅继承五种有限数学形态研究，不签六形态全环境/正式策略验收。固定source core1c4、输入档案4b，不修改core/registry/rootdocs、正式UI、通知、账户或生产，不push/PR、不采集或增费。随机种子不适用，无调参/拟合。复现仅新run-id并沿原kernel禁网、Node512MiB old-space/独立Python512MiB地址空间、外层55秒；512MiB不是Node RSS承诺。不要为复用已有结果重复计算。','']
    with (HERE/'NATIVE_PATTERN_WINDOW.md').open('x',encoding='utf-8') as stream:stream.write('\n'.join(out))
    print(json.dumps({'state':'matched','patternRows':240,'existingLabelsRechecked':600,'newLabels':0,'mismatchCount':0,'maxNumericDifference':max_error}))
    return 0


if __name__=='__main__':sys.exit(main())
