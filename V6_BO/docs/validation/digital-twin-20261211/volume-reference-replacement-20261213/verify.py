"""One independent Fraction implementation of the new support branch only.
Never executes the old 6-pattern/library/baseline or makes a new price label.
"""
from pathlib import Path
from fractions import Fraction as F
import json,hashlib,sys,os
HERE=Path(__file__).resolve().parent
sha=lambda b:hashlib.sha256(b).hexdigest()
def read(p,pin=None,exact=False):
 b=Path(p).read_bytes()
 if len(b)>(2 if pin else 8)*1024*1024:raise ValueError('input above frozen bound')
 if pin is not None:assert sha(b)==pin['sha256'] and len(b)==pin['bytes']
 return json.loads(b,parse_float=F) if exact else json.loads(b)
def candidate(bars,i,old):
 if old=='insufficient_data':return {'state':old,'transition':'unknown-preserved','atoms':None,'mechanism':None}
 assert old in ('matched','not_matched') and i>=20
 b=bars[i];vol=sorted(x['volume'] for x in bars[i-20:i]);total=sum(vol);mean=F(total,20);med=F(vol[9]+vol[10],2)
 tr=gain=loss=F(0)
 for j in range(i-13,i+1):
  x=bars[j];pc=bars[j-1]['close'];tr+=max(x['high']-x['low'],abs(x['high']-pc),abs(x['low']-pc));d=x['close']-pc;gain+=max(0,d);loss+=max(0,-d)
 atr=tr/14;rsi=F(50 if gain==0 else 100) if loss==0 else 100-100/(1+gain/loss)
 assert atr>0 and mean>0
 gates={'distanceAtLeast2ATR':max(x['high'] for x in bars[i-19:i+1])-b['close']>=2*atr,'rsi30to55':30<=rsi<=55,'notBelow96pctLow10':b['low']>=min(x['low'] for x in bars[i-9:i+1])*F('0.96'),'up':b['close']>b['open'] and b['high']>b['low'],'medianVolumeGate':b['volume']<=med*F('0.7')}
 passed=all(gates.values());state='matched' if passed else 'not_matched';transition=('retained-match' if passed else 'removed-match') if old=='matched' else ('new-match' if passed else 'unchanged-nonmatch')
 return {'state':state,'transition':transition,'atoms':{'atr':atr,'rsi':rsi,**gates},'mechanism':{'previous20Count':20,'previous20ExcludesCurrent':True,'meanVolumeFraction':{'numerator':total,'denominator':20},'medianVolumeFraction':{'numerator':vol[9]+vol[10],'denominator':2},'maximumShareFraction':{'numerator':vol[-1],'denominator':total},'meanAboveMedian':mean>med,'meanEqualsMedian':mean==med,'medianZero':med==0}}
def stats(values):
 v=sorted(values);n=len(v)
 return {'n':n,'up':sum(x>0 for x in v),'down':sum(x<0 for x in v),'flat':sum(x==0 for x in v),'meanPct':sum(v,F(0))/n if n else None,'medianPct':v[n//2] if n%2 else (v[n//2-1]+v[n//2])/2 if n else None,'minPct':v[0] if n else None,'maxPct':v[-1] if n else None}
def main():
 if os.environ.get('DTL48_REPLACEMENT_AUTHORIZED')!='reviewed-once' or len(sys.argv)!=5:raise ValueError('separate exact one-group approval required')
 mf,out,plan_sha=sys.argv[1:];out=Path(out);pbytes=(HERE/'plan.json').read_bytes();assert sha(pbytes)==plan_sha;p=json.loads(pbytes);manifest=read(mf,p['inheritedInputManifest']);actual=read(out/'result.json')
 differences=[];comparison_count=0
 def compare(expected,got,at):
  nonlocal comparison_count
  comparison_count+=1
  if isinstance(expected,F):
   ok=got is not None and abs(F(str(got))-expected)<=F('0.0000000001')
  else:ok=expected==got
  if not ok:differences.append({'at':at,'expected':str(expected) if isinstance(expected,F) else expected,'actual':got})
 for pin in p['inputs']:
  c=next(c for c in manifest['cases'] if c['symbol']==pin['symbol']);bars=read(c['input']['path'],pin['input'],True)['stock']['bars'];base=read(c['actualResult']['path'],pin['actualResult']);labels=read(c['labels']['path'],pin['labels'],True)['rows'];result=next(x for x in actual['results'] if x['symbol']==pin['symbol']);rows=[]
  assert len(result['rows'])==len(bars)==len(base['rows'])==len(labels)==500
  for i,b in enumerate(bars):
   old=next(x for x in base['rows'][i]['predicateStates'] if x['id']=='pattern/support-stabilization')['state'];v=candidate(bars,i,old);rows.append(v);got=result['rows'][i];prefix=pin['symbol']+'/'+str(i)
   assert got['date']==base['rows'][i]['date']==labels[i]['date']==b['date']
   compare(old,got['baselineState'],prefix+'/baselineState')
   for key in ('state','transition','mechanism'):compare(v[key],got[key],prefix+'/'+key)
   if v['atoms'] is None:compare(None,got['atoms'],prefix+'/atoms')
   else:
    for k,x in v['atoms'].items():compare(x,got['atoms'][k],prefix+'/atoms/'+k)
  transitions={t:sum(r['transition']==t for r in rows) for t in ['new-match','removed-match','retained-match','unchanged-nonmatch','unknown-preserved']};compare(transitions,result['transitions'],pin['symbol']+'/transitions')
  for h in [1,3,5,10,20]:
   ag=next(x for x in result['groups'] if x['horizon']==h)['byGroup']
   for group in ['new-match','removed-match','retained-match','unchanged-nonmatch','unknown-preserved','candidate-matched']:
    ls=[next(l for l in labels[i]['labels'] if l['horizon']==h) for i,r in enumerate(rows) if (r['state']=='matched' if group=='candidate-matched' else r['transition']==group)];states={}
    for l in ls:states[l['state']]=states.get(l['state'],0)+1
    at=pin['symbol']+'/'+str(h)+'/'+group;compare(len(ls),ag[group]['formationRows'],at+'/formationRows');compare(states,ag[group]['labelStates'],at+'/labelStates')
    for key,value in stats([l['priceChangePct'] for l in ls if l['state']=='available-provided-observation']).items():compare(value,ag[group][key],at+'/'+key)
 result={'schemaVersion':1,'methodId':p['methodId'],'operation':'new-support-volume-median-Fraction-only','status':'verified' if not differences else 'differences-preserved','comparisonCount':comparison_count,'differences':differences,'resultSha256':sha((out/'result.json').read_bytes()),'planSha256':plan_sha,'numericToleranceAbsolutePercentagePoints':'1e-10','predicateAndTransitionTolerance':'none','originalBaselinePredicatesRecomputed':0,'priceLabelsRecomputed':0,'old600000Calls':0,'newMarketRequests':0,'outOfSample':False,'causal':False,'canTrain':False,'canTrade':False,'canNotify':False}
 with (out/'independent.json').open('x') as f:json.dump(result,f,ensure_ascii=False,indent=2);f.write('\n')
 lines=['# 原48.b：前20根均量替换为中位量的实际反事实结果','',
  '**独立复核：'+result['status']+'；差异'+str(len(differences))+'条。** 失败和零值均保留，不因部分结果有利改写整组。','',
  '仅原四股每股500根收件后数学研究；原基线和9844价变标签复用，未重新调用旧六形态或生成新标签。已看过数据后提出这一机制，不是样本外、因果、成交净收益或正式优化。','',
  '|证券|新增|移除|保留|未变不匹配|未知|','|---|---:|---:|---:|---:|---:|']
 for c in actual['results']:
  t=c['transitions'];lines.append('|'+c['symbol']+'|'+ '|'.join(str(t[k]) for k in ['new-match','removed-match','retained-match','unchanged-nonmatch','unknown-preserved'])+'|')
 lines+=['','## 全部固定期限与组别','',
  '|证券|后续已供根数|组别|标签n|涨/跌/平|均值%|中位数%|最小/最大%|超窗null|',
  '|---|---:|---|---:|---|---:|---:|---|---:|']
 def number(v):return '—' if v is None else format(v,'.9g')
 for c in actual['results']:
  for h in c['groups']:
   for group,g in h['byGroup'].items():
    lines.append('|'+c['symbol']+'|'+str(h['horizon'])+'|'+group+'|'+str(g['n'])+'|'+str(g['up'])+'/'+str(g['down'])+'/'+str(g['flat'])+'|'+number(g['meanPct'])+'|'+number(g['medianPct'])+'|'+number(g['minPct'])+'/'+number(g['maxPct'])+'|'+str(g['labelStates'].get('beyond-provided-window',0))+'|')
 lines+=['','主要终点是原匹配如何迁移及前20量分布关系，全部逐日分数保于result.json；本表只是原标签描述，不以平均表现自动挑最优组。新入、移除、无差异和变差都不删。','',
  '原六定义整体独验178差异仍保留，原support无差异只用于复用其固定资格/基线；本组候选独验状态独立报告。旧600000、原标签、原策略/权重/账户/通知/生产均未改变，训练和新增费用0。']
 with (out/'READOUT.md').open('x') as f:f.write('\n'.join(lines)+'\n')
 print(json.dumps({'status':result['status'],'differences':len(differences),'comparisons':comparison_count}));return 1 if differences else 0
if __name__=='__main__':sys.exit(main())
