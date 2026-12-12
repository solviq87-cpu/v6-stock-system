#!/usr/bin/env python3
"""Independent Decimal price arithmetic on the retained original private input.
Does not execute Node, fetch data, train, scan, or repeat original predicates.
Published state counts describe stored original predicate outputs, not a second
implementation of the five definitions. Never overwrite prior evidence.
"""
import base64, hashlib, json, sys
from pathlib import Path
from decimal import Decimal, localcontext
from datetime import datetime, timezone

def sha(raw): return hashlib.sha256(raw).hexdigest()
def encoded(value): return (json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False)+'\n').encode()
def distribution(values):
    v=sorted(values); n=len(v)
    return dict(n=n,up=sum(x>0 for x in v),down=sum(x<0 for x in v),flat=sum(x==0 for x in v),
                meanPct=sum(v)/n if n else None, medianPct=(v[n//2] if n%2 else (v[n//2-1]+v[n//2])/2) if n else None,
                minPct=v[0] if n else None,maxPct=v[-1] if n else None)

def main(private_root, public_root):
    private=Path(private_root); output=Path(public_root)
    intake=json.loads((private/'intake-result.json').read_bytes()); original=json.loads((private/'daily-study/result.json').read_bytes())
    correction=json.loads((private/'source-identity-correction.json').read_bytes())
    assert correction['originalResultSha256']==sha((private/'daily-study/result.json').read_bytes())
    assert correction['originalPlanSha256']==sha((private/'daily-study/plan.json').read_bytes())
    assert correction['exactDriverGitBytesMatchOriginalPlanHash'] is True
    raw=base64.b64decode(intake['rawEvidence']['data'],validate=True)
    assert sha(raw)==intake['rawHash']==original['plan']['providerRawSha256']
    raw_rows=json.loads(raw)['data']['sh'+intake['stock']['symbol']]['day'][-500:]
    bars=intake['stock']['bars']; rows=original['rows']; assert len(bars)==len(rows)==len(raw_rows)==500
    tolerance=Decimal('1e-9'); checks=0; max_delta=Decimal(0)
    def compare(actual, expected):
        nonlocal checks,max_delta
        checks+=1
        if expected is None: assert actual is None; return
        delta=abs(Decimal(str(actual))-Decimal(expected)); max_delta=max(max_delta,delta); assert delta<=tolerance,(actual,str(expected))
    with localcontext() as ctx:
        ctx.prec=50
        close=[Decimal(r[2]) for r in raw_rows]
        for b,r,record in zip(bars,raw_rows,rows):
            assert b['date']==r[0]==record['date'] and b['knownAt']==record['sourceFirstKnownAt']==intake['retrievedAt']
            for key, index in [('open',1),('close',2),('high',3),('low',4)]: assert Decimal(str(b[key]))==Decimal(r[index])
            assert Decimal(b['volume'])==Decimal(r[5])*100
        available=0
        for i,row in enumerate(rows):
            assert [l['horizon'] for l in row['labels']]==[1,3,5,10,20]
            for label in row['labels']:
                target=i+label['horizon']
                if target<len(rows):
                    available+=1;assert label['state']=='available-provided-observation' and label['targetDate']==rows[target]['date']
                    compare(label['priceChangePct'],(close[target]/close[i]-1)*100)
                else: assert label['state']=='beyond-provided-window' and label['priceChangePct'] is None and label['targetDate'] is None
        changes=[(close[i]/close[i-1]-1)*100 for i in range(1,len(close))]
        aggregate=original['aggregate']
        for key,value in distribution(changes).items(): compare(aggregate['observedDailyChange'][key],value)
        peak=close[0]; maximum=Decimal(0)
        for value in close:
            peak=max(peak,value); maximum=max(maximum,(1-value/peak)*100)
        compare(aggregate['pathRisk']['maxDrawdownPct'],maximum)
        indices=[i for i,b in enumerate(bars) if b['date']>='2026-12-01']; assert indices and indices[0]>0
        compare(aggregate['december']['fromPriorProvidedClosePct'],(close[indices[-1]]/close[indices[0]-1]-1)*100)
        for key,expect in [('observedBars',len(indices)),('up',sum(changes[i-1]>0 for i in indices)),('down',sum(changes[i-1]<0 for i in indices)),('flat',sum(changes[i-1]==0 for i in indices))]: compare(aggregate['december'][key],expect)
        assert aggregate['availableLabels']==available==2461 and aggregate['beyondProvidedLabels']==39
        groups=0
        for s in original['summaries']:
            for state in ['pass','fail','unknown']:
                selected=[i for i,row in enumerate(rows) if next(x['status'] for x in row['states'] if x['id']==s['id'])==state]
                compare(s['counts'][state],len(selected))
                for h in s['horizons']:
                    values=[(close[i+h['horizon']]/close[i]-1)*100 for i in selected if i+h['horizon']<len(close)]
                    for key,value in distribution(values).items(): compare(h['groups'][state][key],value)
                    groups+=1
    now=datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')
    source={'status':'observed-unverified','provider':intake['provider'],'symbol':intake['stock']['symbol'],
            'supplierFinalityConfirmed':False,'firstKnownAt':intake['retrievedAt'],'rawSha256':intake['rawHash'],
            'priceBasis':'unadjusted','volumeUnit':'shares','independentUniverseCoverage':False}
    # Only arithmetic that was actually rechecked is public here; do not export
    # unchecked volatility estimates, raw OHLCV, private paths or access IDs.
    public_aggregate={k:aggregate[k] for k in ['securities','bars','firstDate','lastDate','december','observedDailyChange','availableLabels','beyondProvidedLabels']}
    public_aggregate['maxClosePathDrawdownPct']=aggregate['pathRisk']['maxDrawdownPct']
    names=['名称','目的','研究对象','数据来源','统计期间','更新时间','样本范围','应有样本数','实际样本数','有效样本数','排除样本','缺失数据','研究方法','计算口径','对照基准','公式及版本','当前结果','历史分布','统计不确定性','支持证据','反对证据','未知部分','成功案例','失败案例','通俗结论','适用场景','不适用场景','已知局限','后续验证','修订记录']
    values=[('observed','浦发银行500日日线及12月观察'),('observed','研究原五个形态在延长历史窗口的价格分布，积累真实失败和未知'),
      ('observed','600000；仅一只证券'),('observed',source),('observed',{'from':aggregate['firstDate'],'through':aggregate['lastDate']}),('observed',now),
      ('observed','同一公开回包500根未复权日线；不代表全市场'),('missing',None),('observed',{'bars':500,'dailyChanges':499,'independentSecurities':1}),
      ('observed',{'availableProvidedObservationLabels':2461,'beyondProvidedWindow':39}),('zero',0),('missing','全市场名册、资金/板块PIT、证券状态及完整全段交易日历'),
      ('observed','复用原五形态函数；Python Decimal独立复核价格变化、分组统计及最大收盘路径回撤。形态谓词未作第二实现独验。'),
      ('observed','100×(目标收盘/当前收盘-1)；H为后续第H根已提供日线，不冒正式T+H；不计成交/费用/公司行为'),
      ('observed','同一股同窗口的满足/不满足/未知组；不是独立同期市场基准'),('observed',{'driverGit':correction['resolvedActualDriverCommit'],'driverSha256':original['plan']['driverSha256']}),
      ('observed',public_aggregate),('observed',original['summaries']),('sample-insufficient','单股、重复重叠窗口与事后收件，不具有独立策略效果样本；未计算显著性'),
      ('observed',{'checkedPriceLabels':2461,'checkedGroupedDistributions':groups,'maxAbsoluteDelta':str(max_delta)}),
      ('observed','N反转/老鸭头满足0；箱体/均线形态的平均价格表现不能证明增量优势；四体系历史决策均未知'),
      ('missing','历史当时可知快照、真实可成交性及全市场适配性'),('not-applicable','未定义真实选股成功样本，不能按后来上涨倒填'),
      ('not-applicable','完整保留未知/原登记错误及不支持假设的价格统计；不是正式亏损归因'),
      ('observed',f"该单股12月9根为6涨2跌1平，区间相对前根收盘变化{aggregate['december']['fromPriorProvidedClosePct']:.6f}%；500根最大收盘路径回撤{public_aggregate['maxClosePathDrawdownPct']:.6f}%。不判断A股全市场。"),
      ('observed','已提供日线的事后解释、风险样本和原研究消费者展示'),('not-applicable','实时决策、正式策略升级、收益承诺、全市场牛熊或极端生存结论'),
      ('observed','未经独立认证供应商定稿、公司行为和全段交易日历；数据当前才收到，不能用于历史因果决策'),
      ('unrun','合法积累逐时点原始快照/证券名册/成熟四类样本后自动补跑；长期主机和免费期限另核'),
      ('observed',{'operation':'首次延长500根输入；旧120根成果不改写','sourceIdentityCorrection':correction})]
    result={'schemaVersion':1,'researchId':'DTL80-daily-20261212','classification':'post-receipt-single-stock-description-not-historical-decisions',
       'source':source,'aggregate':public_aggregate,'summaries':original['summaries'],'calculatedAt':now,
       'displayContract':{'version':'qs-research-result-contract-v1','fields':[dict(field=i+1,name=names[i],state=state,value=value) for i,(state,value) in enumerate(values)]},
       **{k:False for k in ['canTrade','canNotify','canTrain','rankingAuthorized','executionCertified','verifiedLive','productionWeightsChanged']}}
    result['resultFingerprint']=sha(encoded(result)); result_raw=encoded(result)
    receipt={'schemaVersion':1,'status':'matched','resultSha256':sha(result_raw),'resultBytes':len(result_raw),'resultFingerprint':result['resultFingerprint'],
       'independentImplementation':'Python Decimal precision50; original raw Tencent six-field source parsed independently; no Node or original predicates executed',
       'scope':'2461 price labels,75 grouped distributions,stored original state counts,499 daily changes,December9 counts/change,max close-path drawdown',
       'sourceAuthentication':False,'executionCertified':False,'canTrade':False,'canNotify':False,'independentPredicateVerification':False,
       'numericComparisons':checks,'mismatchCount':0,'maxAbsoluteDelta':str(max_delta),'absoluteTolerance':'1e-9',
       'inputRawSha256':sha(raw),'originalPrivateResultSha256':correction['originalResultSha256'],'scriptSha256':sha(Path(__file__).read_bytes())}
    for name,value in [('daily-observation-20261212.json',result_raw),('daily-observation-20261212-independent.json',encoded(receipt))]:
        with (output/name).open('xb') as f: f.write(value)
    print(json.dumps({'status':'matched','numericComparisons':checks,'groups':groups,'checkedPriceLabels':2461,'mismatchCount':0,'resultBytes':len(result_raw),'resultSha256':sha(result_raw),'maxDelta':str(max_delta)}))

if __name__=='__main__': main(*sys.argv[1:])
