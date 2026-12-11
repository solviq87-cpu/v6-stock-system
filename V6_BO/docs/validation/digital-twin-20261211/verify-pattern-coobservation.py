#!/usr/bin/env python3
"""Independent date-set oracle and Fraction arithmetic on SAVED labels only."""
import argparse
import collections
from decimal import Decimal
from fractions import Fraction
import hashlib
import itertools
import json
import math
import os
from pathlib import Path
import subprocess
import sys

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
sha=lambda value:hashlib.sha256(value).hexdigest()
HS=[1,3,5,10,20]
IDS=['research/n-reversal','fourteen/volume-left-peak','fourteen/ma-glue-break','research/web-box-break-close','research/old-duck-head']


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--run-id',required=True);args=parser.parse_args()
    assert args.run_id.isascii() and args.run_id.replace('-','').isalnum()
    prefix='pattern-coobservation-'+args.run_id
    assert not (HERE/(prefix+'-independent.json')).exists(),'old oracle evidence cannot be overwritten or implicitly repeated'
    result_raw=(HERE/(prefix+'-result.json')).read_bytes();result=json.loads(result_raw)
    plan_raw=(HERE/result['planFile']).read_bytes();plan=json.loads(plan_raw)
    assert sha(plan_raw)==result['planSha256'] and sha((HERE/'pattern-coobservation.py').read_bytes())==plan['primaryScriptSha256']
    body={k:v for k,v in result.items() if k!='resultBodySha256'}
    assert sha(json.dumps(body,ensure_ascii=False,separators=(',',':')).encode())==result['resultBodySha256']
    data=[];decimal_data=[]
    for source in plan['inputs']:
        raw=subprocess.check_output(['git','show',source['commit']+':'+source['path']],cwd=ROOT,env={**os.environ,'GIT_TERMINAL_PROMPT':'0'})
        assert sha(raw)==source['sha256'];data.append(json.loads(raw));decimal_data.append(json.loads(raw,parse_float=Decimal))
    a,b=data;da=decimal_data[0]
    universe={r['date'] for r in a['rows']};assert len(universe)==120
    original_states={r['date']:{p['id']:p['status'] for p in r['candidates']} for r in a['rows']}
    for row in b['rows']:original_states[row['date']].update({p['id']:p['status'] for p in row['patterns']})
    passed={name:{d for d in universe if original_states[d][name]=='pass'} for name in IDS}
    failed={name:{d for d in universe if original_states[d][name]=='fail'} for name in IDS}
    labels={r['date']:{l['horizon']:l for l in r['labels']} for r in da['rows']}
    source_labels={r['date']:r['labels'] for r in a['rows']}
    mismatch=[];max_error=0.0;nonnumeric=0
    def same(actual,expected,where):
        nonlocal max_error,nonnumeric
        if isinstance(expected,Fraction):
            if isinstance(actual,(float,int)) and not isinstance(actual,bool) and math.isfinite(actual):
                error=abs(actual-float(expected));max_error=max(max_error,error);ok=error<=1e-10
            else:nonnumeric+=1;ok=False
        else:ok=actual==expected
        if not ok:mismatch.append({'where':where,'actual':actual,'expected':str(expected) if isinstance(expected,Fraction) else expected})
    assert len(result['matrix'])==120 and result['patternOrder']==IDS and result['horizons']==HS
    for row in result['matrix']:
        same(row['states'],[original_states[row['date']][i] for i in IDS],'matrix/'+row['date'])
        same(row['labels'],source_labels[row['date']],'exact-original-labels/'+row['date'])
    def oracle_stats(dates,h):
        selected=[labels[d][h] for d in sorted(dates)]
        values=sorted(Fraction(l['priceChangePct']) for l in selected if l['state']=='available-price-change')
        n=len(values)
        return {'horizon':h,'formationRows':len(dates),'labelStates':dict(collections.Counter(l['state'] for l in selected)),
                'n':n,'up':sum(v>0 for v in values),'down':sum(v<0 for v in values),'flat':sum(v==0 for v in values),
                'meanPct':sum(values,Fraction())/n if n else None,
                'medianPct':(values[n//2] if n%2 else (values[n//2-1]+values[n//2])/2) if n else None,
                'minPct':values[0] if n else None,'maxPct':values[-1] if n else None}
    declared=list(itertools.combinations(range(5),2))+list(itertools.combinations(range(5),3))
    assert len(result['combinations'])==len(plan['combinations'])==20
    checked_classes=0
    for combo,observed in zip(declared,result['combinations']):
        names=[IDS[i] for i in combo];k=len(combo);all_known=universe.copy()
        for name in names:all_known &= passed[name]|failed[name]
        unknown=universe-all_known
        group_sets={}
        for mask in range(2**k):
            dates=universe.copy()
            for bit,name in enumerate(names):dates &= passed[name] if mask&(1<<bit) else failed[name]
            group_sets[str(mask)]=dates
        group_sets['unknown-any']=unknown
        assert len(observed['classes'])==len(group_sets)
        same(observed['indices'],list(combo),'indices/'+str(combo));same(observed['ids'],names,'ids/'+str(combo))
        same(observed['knownFormations'],len(all_known),'known/'+str(combo));same(observed['unknownFormations'],len(unknown),'unknown/'+str(combo))
        full=str(2**k-1)
        same(observed['allMatchedFormations'],len(group_sets[full]),'intersection/'+str(combo))
        same(observed['onlyOneKnown'],sum(len(ds) for key,ds in group_sets.items() if key!='unknown-any' and int(key).bit_count()==1),'one/'+str(combo))
        same(observed['onlyTwoKnown'],sum(len(ds) for key,ds in group_sets.items() if key!='unknown-any' and int(key).bit_count()==2),'two/'+str(combo))
        same(observed['noneMatchedKnown'],len(group_sets['0']),'none/'+str(combo))
        for entry,(key,dates) in zip(observed['classes'],group_sets.items()):
            checked_classes+=1;same(entry['key'],key,'class-key/'+str(combo));same(entry['dates'],sorted(dates),'class-dates/'+str(combo)+'/'+key)
            same(entry['formationRows'],len(dates),'class-count/'+str(combo)+'/'+key)
            members=None if key=='unknown-any' else [names[j] for j in range(k) if int(key)&(1<<j)]
            same(entry['matchingMembers'],members,'class-members/'+str(combo)+'/'+key)
            assert len(entry['horizons'])==5
            for h,actual in zip(HS,entry['horizons']):
                for name,value in oracle_stats(dates,h).items():same(actual[name],value,'stats/'+str(combo)+'/'+key+'/'+str(h)+'/'+name)
        other=all_known-group_sets[full]
        assert len(observed['otherKnownBaseline'])==5
        for h,actual in zip(HS,observed['otherKnownBaseline']):
            for name,value in oracle_stats(other,h).items():same(actual[name],value,'baseline/'+str(combo)+'/'+str(h)+'/'+name)
        assert sum(map(len,group_sets.values()))==120 and set.union(*group_sets.values())==universe
    schema_path='V6_BO/docs/validation/digital-twin-20261211/capacity-result.json';schema_commit='38b8ec13883fd9f8df035f564a47698254d2c050'
    schema_raw=subprocess.check_output(['git','show',schema_commit+':'+schema_path],cwd=ROOT)
    contract=json.loads(schema_raw)['displayContract']
    values=[plan['version'],'全部固定双/三形态逻辑交集描述，不评价策略共振提升','5形态同股同窗120日期',plan['inputs'],
            '原6/5至11/30；资料截点1796043950783','原源knownAt1796043917596；收件后统计',
            '同一OHLCV，非独立条件/新市场样本',{'combinationDateRows':2400,'independentExpectedUniverse':None},
            {'pairs':10,'triples':10,'uniqueDates':120,'savedLabels':600},
            [{'ids':c['ids'],'known':c['knownFormations'],'unknown':c['unknownFormations'],'allMatched':c['allMatchedFormations']} for c in result['combinations']],
            'any-unknown单列，不当fail；原截点后标签单列',
            '独立源/全市/新行情/费用/自然成熟正式效果缺失',
            'primary逐行mask，oracle日期集合交差+保存标签Fraction',plan,
            '同组合其余fully-known状态；日期分布不同不是因果对照',
            {'version':plan['version'],'primarySha256':plan['primaryScriptSha256'],'oracleSha256':sha(Path(__file__).read_bytes())},
            result['combinations'],'全五期n/方向/均值/中位/范围及零交集，非收益分布认证',
            '相关/重叠、小样本；无置信区间/概率/提升检验',
            '不可变Git输入/文件hash、全组合集合oracle','同源/不同日期分布/零交集不能支持增量效果',
            result['limitations'],{'state':'not-evaluable','value':None},{'state':'not-evaluable','value':None},
            '只表示同日条件共观察，不是系统成功/失败/正确拒绝','原33局部研究与QS/D数据复用',
            '正式全策略共振/收益/排名/因果/自动晋级',result['limitations'],
            '独立源、合法新时期与独立自然成熟正式样本由原owner接续','v1全部10双/10三与五期，固定阈值/无挑最佳/无重算形态标签']
    assert len(values)==30
    display={'version':contract['version'],'adaptation':plan['version'],'sourceContract':contract['sourceContract'],
             'schemaReference':{'commit':schema_commit,'path':schema_path,'sha256':sha(schema_raw)},
             'fields':[{**row,'state':'not-applicable' if row['field'] in [23,24] else 'missing' if row['field'] in [12,22] else 'sample-insufficient' if row['field']==19 else 'observed','value':value} for row,value in zip(contract['fields'],values)]}
    proof={'schemaVersion':1,'state':'matched' if not mismatch else 'failed-preserved','mismatchCount':len(mismatch),'mismatches':mismatch,
           'maximumNumericDifferencePctPoints':max_error,'nonnumericComparisonFailures':nonnumeric,'declaredAbsoluteTolerancePctPoints':1e-10,
           'resultSha256':sha(result_raw),'oracleScriptSha256':sha(Path(__file__).read_bytes()),'method':'independent pass/fail DATE SET intersections/differences, Fraction of saved serialized percentages; no raw price or shape formula run',
           'checkedCombinations':20,'checkedClasses':checked_classes,'existingLabelsChecked':600,'newLabelSamples':0,
           'displayContract':display,'formalFourSampleClasses':result['formalFourSampleClasses'],'independentMatureFormalEffectSamples':0,
           'independentEvidenceCount':None,'distinctSourceFamilies':1,'canTrade':False,'canNotify':False}
    with (HERE/(prefix+'-independent.json')).open('x',encoding='utf-8') as stream:json.dump(proof,stream,ensure_ascii=False,indent=2);stream.write('\n')
    print(json.dumps({'state':proof['state'],'mismatchCount':len(mismatch),'maxNumericDifferencePctPoints':max_error,'combinations':20,'classes':checked_classes,'newLabels':0}))
    return 0 if not mismatch else 1


if __name__=='__main__':sys.exit(main())
