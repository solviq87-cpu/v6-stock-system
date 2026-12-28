"""Run from the repository with the two recorded Git objects present. No network."""
from pathlib import Path
from collections import Counter
from statistics import mean
import csv,io,json,hashlib,subprocess
M='7b30a02ad046ec3361b21680e548c22ad793abe3'
A='c1a8e6f30d5e2db1e97f2d66f22c84accaa29c52'
base='docs/validation/fayo-independent-20261226/recheck/'
d='V6_BO/docs/validation/digital-twin-20261211/acceptance-80.json'
o='docs/validation/fayo-unified-20261226/open.csv'
series='09.p 09.r 11.a 11.b 12.a 13.a 15.a 17.a 18.a 20.a 21.b 22.b 25.a 27.a 28.a 31.a 31.b 32.j 40.a 41.c 41.d 42.b 44.a 45.a 45.b 48.c 48.e 49.b 49.e 49.g 51.a 51.b 51.c 51.d 80.i'.split()
files={}
def get(file,pin=A):
    path=(base if pin==A else '')+file
    raw=subprocess.check_output(['git','show',pin+':'+path])
    files[file]={'pin':pin,'path':path,'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw)}
    if file.endswith('.csv'): return list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
    return json.loads(raw)
std={q['id']:p['title']+' · '+q['requirement'] for p in get(d,M)['items'] for q in p['acceptanceConditions'] if q['id'] in series}
old={r['编号']:r for r in get(o,M) if r['编号'] in series}
assert len(old)==len(std)==len(set(series))==35 and all(old[i]['原任务']==std[i] for i in series)
m={}
def pick(row,fields):return {f:row[f] for f in fields.split()}
def num(rows,k):return sum(int(r[k]) for r in rows)
def tab(rows,k):return dict(Counter(r[k] for r in rows))
dr=get('strategy/drift.csv')
e=[r for r in dr if r['holmP']!='']
q=get('strategy/drift.json')
m['drift']={'keys':len(tab(dr,'key')),'windows':len(dr),'estimates':len(e),'declines':sum(float(r['changeBp'])<0 for r in e),'lowerCI':sum(float(r['hi95'])<0 for r in e),'minHolm':min(float(r['holmP']) for r in e),'directionPreserved':sum(float(r['changeBp'])<0 and float(r['turnoverStyleChangeBp'])<0 for r in e)}
assert list(m['drift'].values())[2:]==[q[x] for x in 'eligibleIntervals lowerUnadjusted confidenceBelowZero minHolm directionPreserved'.split()],m['drift']
m['pool']=get('strategy/r5404/inputs.json')['mainOverlap']
m['touch']=[pick(r,'code inNative openingAtLimit firstUpperIntervalEnd openToCloseBp') for r in get('strategy/r5404/minutes.csv') if r['code'] in ('603069','603109')]
h=get('strategy/extension-results.json')['highOnlyFades']
assert sum(h['statuses'].values())==h['primary'] and h['eligible']['nonPositiveNet']+h['eligible']['positiveNet']==h['eligible']['events']==h['statuses']['price_only']
m['fades']=pick(h,'primary statuses')|pick(h['eligible'],'nonPositiveNet positiveNet')
rd=get('market/regime-daily.csv')[-60:]
br=get('strategy/cross-summary.json')['breadth']
m['regime']={'days':[rd[0]['day'],rd[-1]['day']],'daysDownOver80':[r['day'] for r in rd if int(r['down'])>int(r['observed'])*.8],'observed':num(rd,'observed'),'nov20':next(pick(r,'down observed') for r in rd if r['day']=='2026-11-20'),**pick(br,'knownSessions divergenceDays longWindow')}
warm=[r for r in get('strategy/warm-technical.csv') if r['declaredKey']=='sameCoverage/six-multiple-vs-single' and r['support']=='as-shipped' and r['environment'] in ('all','declineMajority','otherBreadth')]
m['warm']={r['environment']:pick(r,'passRows hitsWithPrice netNegative opening_limit_up closing_limit_down unmatured suspended_or_no_amount ex_memo dailyDeltaBp pairedDays lower95Bp upper95Bp') for r in warm}
for k in 'passRows hitsWithPrice netNegative opening_limit_up closing_limit_down unmatured'.split():assert int(m['warm']['all'][k])==sum(int(m['warm'][key][k]) for key in ['declineMajority','otherBreadth'])
X=get('market/extreme.json')
m['limits']={'rows':X['rows'],'blocked':{t:pick(X['perDay'][t],'lowerOpen blockedSellLower') for t in ['2015-07-08','2025-04-07','2025-04-08']}, **pick(X,'queueFill exitability'),'up':next(pick(r,'highEqualsUpper openEqualsUpper limitUp') for r in get('market/extremes.csv') if r['day']=='2024-10-08')}
m['edge']=pick(get('market/edge-after.json')['mixed'],'status total knownDenominator yes no unknown')
m['inheritedMinutes']=pick(old['15.a'],'实证结论 缺口或依据')
od=get('root/order.csv');m['order']={'series':len(od),'direction':tab(od,'order'),'status':tab(od,'status'),'flips':get('root/order-runtime.json')['signalFlipsVerified']}
ind=get('market/industry.json');rot=get('market/rotation.csv')
m['rotation']={'industries':ind['industryCount'],'observations':len(rot),'changes':sum(l['code']!=r['code'] for l,r in zip(rot,rot[1:])),'nextObservations':ind['rotation']['nextObservations']}
assert m['rotation']['changes']==ind['rotation']['leaderChanges']
st=get('market/style-daily.csv')
m['style']={'indexCells':sum(sum(k.isdigit() and v!='' for k,v in r.items()) for r in st),'last60Pairs':dict(Counter('leading' if z>0 else 'trailing' if z<0 else 'tie' for r in st[-60:] for z in [float(r['399330'])-float(r['399010'])]))}
ma=get('strategy/panel-matrix.json');ma2=get('strategy/panel-matrix.csv')
assert m['style']['indexCells']==ma['indexChecks'] and len(ma2)==ma['registryCells']
m['matrix']=pick(ma,'registryLeaves registryCells registrySupplied allPeriodWithPrice')|{'eval':get('strategy/projection.json')['overview']['evaluated'],'environments':len(tab(ma2,'environment'))}
f=get('strategy/panel-extra.json')
m['official']=pick(f,'rawCodeCount alignedFull84 fullUnknownSignals')|{'symbolsMissing':len(f['unsubmittedMissingOHLCV'])}
assert f['alignedFull84']*84*4==f['fullUnknownSignals']
res=[r for r in ma2 if r['environment']=='all' and r['declaredKey'].startswith('research36:')]
m['research']={'leaves':len(res),'pricedLeaves':sum(int(r['hitsWithPrice'])>0 for r in res),**{k:num(res,k) for k in 'passRows failRows unknownOrOutside symbolDays'.split()}}
assert sum(m['research'][k] for k in ['passRows','failRows','unknownOrOutside'])==m['research']['symbolDays']
sc=get('strategy/r5404/cost.csv'); inter=get('strategy/r5404/balanced.json')['intersection']
m['cost']={'rows':len(sc),'balancedSymbols':len(inter),'scenario':{}}
for n in ('3','5'):
    g=[r for r in sc if r['h']==n and r['slipEachBp']=='5' and r['status']=='scenario']
    delta=mean(float(r['netBP']) for r in g if r['arm']=='ranked')-mean(float(r['netBP']) for r in g if r['arm']=='excluded')
    m['cost']['scenario'][n]={'arms':tab(g,'arm'),'rankedMinusExcludedBp':round(delta,6)}
ab=get('strategy/transfer.json'); rank=get('strategy/raa52/transfer-ranks.json')
m['ablation']={'n':ab['featureCount'],'pAdj':{k:r['bonferroniFive'] for k,r in ab['primary'].items()},**pick(rank,'checks exactMatches'),'omittedWVMA20':[pick(r,'scope sample netDays deltaNet5') for r in get('strategy/transfer-summary.csv') if r['h']=='5' and r['arm']=='transfer' and r['omit']=='qlib_wvma20']}
m['funds']={**get('strategy/r1973/flow-source.json')['total'],'isolated':pick(get('strategy/r1973/flow-after.json')['pairs']['matchedTargetNoExDate'],'n changed')}
fin=get('strategy/r1973/financial-reader.json')
m['financial']=pick(fin['measurements'],'nPeriod nQuarter day reportDate')|{'scores':{k:fin['timing'][k]['score'] for k in ['eventDayClose','day25Close','preQuarter','both']}}
h=get('strategy/raa52/source-window.json');p=get('strategy/raa52/pair-horizon.json');m['memory']={**h['knowledge']['diagnostics'],'genuinePredictionPairs':h['genuinePredictionPairs'],'correctedAnchored':p['totals']['anchored']['correctedHorizon'],'earned':p['earnedPairs']}
co=get('strategy/common.json');days=get('strategy/common-days.csv');keys=get('strategy/common.csv')
assert len(days)==co['days'] and len(keys)==co['registry'] and num(days,'commonDay')==co['pricedAllDays'] and num(days,'allBasketsPriced')==co['allBasketsPricedDays']
m['common']=pick(co,'days denominator complete priceEligible available unsupported pricedAnyDays pricedAllDays allBasketsPricedDays')|{'oversold':next(pick(r,'slip0ReferenceBp slip0DeltaBp slip0Lo95 slip0Hi95') for r in keys if r['declaredKey']=='research36:oversold')}
print(json.dumps({'main':M,'independent':A,'standards':std,'metrics':m,'sources':files},ensure_ascii=False,indent=2))
