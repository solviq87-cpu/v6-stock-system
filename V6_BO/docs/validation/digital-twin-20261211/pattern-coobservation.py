#!/usr/bin/env python3
"""Original33: join only existing pattern states and existing price labels.

No pattern formula, JS, raw price oracle, signal engine or market request.
All20 fixed pairs/triples are retained, including zero intersections.
"""
import argparse
import datetime
import hashlib
import itertools
import json
import math
import os
from pathlib import Path
import subprocess

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
IDS=['research/n-reversal','fourteen/volume-left-peak','fourteen/ma-glue-break','research/web-box-break-close','research/old-duck-head']
HS=[1,3,5,10,20]
INPUTS=[{'commit':'4b720cbb05ad31382294d5c7184acb12a43e3665','path':'V6_BO/docs/validation/digital-twin-20261211/pattern-window-baseline-public.json','sha256':'ea77eb0ef50564d0155415db592f03e91dfacb6769647eed3cb7664527c78986'},
        {'commit':'e257e79d525850870e95394773878f25aa30858e','path':'V6_BO/docs/validation/digital-twin-20261211/native-pattern-window-baseline-result.json','sha256':'6b9f194f7eea6cba7b059417ee8bc7a8464e3f61161a800d4d02942c3bd95443'}]
sha=lambda raw:hashlib.sha256(raw).hexdigest()
canonical=lambda value:json.dumps(value,ensure_ascii=False,separators=(',',':')).encode()


def store(path,value):
    with path.open('x',encoding='utf-8') as stream:json.dump(value,stream,ensure_ascii=False,indent=2);stream.write('\n')


def load_inputs():
    values=[];bindings=[]
    for source in INPUTS:
        raw=subprocess.check_output(['git','show',source['commit']+':'+source['path']],cwd=ROOT,env={**os.environ,'GIT_TERMINAL_PROMPT':'0'})
        assert sha(raw)==source['sha256']
        bindings.append({**source,'bytes':len(raw),'gitBlob':subprocess.check_output(['git','rev-parse',source['commit']+':'+source['path']],cwd=ROOT,text=True).strip()})
        values.append(json.loads(raw))
    a,b=values
    assert a['input']['normalizedInputFingerprint']==b['input']['normalizedInputFingerprint']
    assert a['originalArchive']['asOf']==b['analysisCutoff']==1796043950783
    assert a['originalArchive']['runId']==b['originalArchiveHash']
    assert len(a['rows'])==len(b['rows'])==120
    rows=[]
    for left,right in zip(a['rows'],b['rows']):
        assert left['date']==right['date'] and left['prefixFingerprint']==right['prefixFingerprint']
        assert left['labels']==right['labels'] and [l['horizon'] for l in left['labels']]==HS
        found={p['id']:p['status'] for p in left['candidates']+right['patterns']}
        assert set(found)==set(IDS) and all(found[i] in ['pass','fail','unknown'] for i in IDS)
        assert left['sourceFirstKnownAt']==right['sourceFirstKnownAt']==1796043917596
        for label in left['labels']:
            assert label['priceChangePct'] is None or math.isfinite(label['priceChangePct'])
        rows.append({'date':left['date'],'states':[found[i] for i in IDS],
                     'sourceFirstKnownAt':1796043917596,'originalPrefixFingerprint':left['prefixFingerprint'],'labels':left['labels']})
    return values,bindings,rows


def stats(labels,h):
    selected=[next(l for l in row if l['horizon']==h) for row in labels]
    states={}
    for label in selected:states[label['state']]=states.get(label['state'],0)+1
    values=sorted(label['priceChangePct'] for label in selected if label['state']=='available-price-change')
    n=len(values)
    return {'horizon':h,'formationRows':len(selected),'labelStates':states,'n':n,
            'up':sum(v>0 for v in values),'down':sum(v<0 for v in values),'flat':sum(v==0 for v in values),
            'meanPct':sum(values)/n if n else None,
            'medianPct':(values[n//2] if n%2 else (values[n//2-1]+values[n//2])/2) if n else None,
            'minPct':values[0] if n else None,'maxPct':values[-1] if n else None}


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--run-id',required=True);args=parser.parse_args()
    assert args.run_id.isascii() and args.run_id.replace('-','').isalnum()
    prefix='pattern-coobservation-'+args.run_id
    for suffix in ['plan','result']:assert not (HERE/(prefix+'-'+suffix+'.json')).exists(),'existing result cannot be overwritten'
    values,bindings,rows=load_inputs()
    combos=list(itertools.combinations(range(5),2))+list(itertools.combinations(range(5),3));assert len(combos)==20
    plan={'schemaVersion':1,'version':'dtl33-fixed-five-pattern-coobservation-v1','runId':args.run_id,
          'ledger':'https://github.com/solviq87-cpu/v6-stock-system/issues/168#issuecomment-7618100854',
          'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'inputs':bindings,'patternOrder':IDS,
          'combinations':[{'indices':list(c),'ids':[IDS[i] for i in c]} for c in combos],'horizons':HS,
          'classification':'any member unknown -> unknown-any, never fail; otherwise every exact pass subset mask retained',
          'allKnownMasks':'pairs0..3 and triples0..7; bit i corresponds to declared member i, not an independent vote',
          'baseline':'all other fully-known masks; differing date distribution is not causal control',
          'numericContract':{'countsDatesStatesLabels':'exact','floatStatisticsAbsoluteTolerancePctPoints':1e-10,
                             'oracle':'date-set intersection/difference plus Fraction of saved percentage decimal values; no raw-price/label recomputation'},
          'sourceFirstKnownAt':1796043917596,'analysisCutoff':1796043950783,'distinctSourceFamilies':1,
          'independentEvidenceCount':None,'combinedScore':None,'probability':None,
          'seed':'not-applicable; deterministic complete enumeration, no sampling/fitting',
          'primaryScriptSha256':sha(Path(__file__).read_bytes()),'canTrade':False,'canNotify':False}
    store(HERE/(prefix+'-plan.json'),plan)
    results=[]
    for combo in combos:
        k=len(combo);groups={str(mask):[] for mask in range(2**k)};groups['unknown-any']=[]
        for row in rows:
            states=[row['states'][i] for i in combo]
            key='unknown-any' if 'unknown' in states else str(sum((1<<j) for j,s in enumerate(states) if s=='pass'))
            groups[key].append(row)
        known=120-len(groups['unknown-any']);full=str(2**k-1)
        classes=[{'key':key,'matchingMembers':None if key=='unknown-any' else [IDS[combo[j]] for j in range(k) if int(key)&(1<<j)],
                  'formationRows':len(group),'dates':[row['date'] for row in group],
                  'horizons':[stats([row['labels'] for row in group],h) for h in HS]} for key,group in groups.items()]
        other=[row for key,group in groups.items() if key not in [full,'unknown-any'] for row in group]
        results.append({'indices':list(combo),'ids':[IDS[i] for i in combo],'size':k,'knownFormations':known,
                        'unknownFormations':len(groups['unknown-any']),'allMatchedFormations':len(groups[full]),
                        'onlyOneKnown':sum(len(group) for key,group in groups.items() if key!='unknown-any' and int(key).bit_count()==1),
                        'onlyTwoKnown':sum(len(group) for key,group in groups.items() if key!='unknown-any' and int(key).bit_count()==2),
                        'noneMatchedKnown':len(groups['0']),'classes':classes,
                        'otherKnownBaseline':[stats([row['labels'] for row in other],h) for h in HS]})
    body={'schemaVersion':1,'methodVersion':plan['version'],'runId':args.run_id,'planFile':prefix+'-plan.json',
          'planSha256':sha((HERE/(prefix+'-plan.json')).read_bytes()),'classification':'post-receipt-mathematical-pattern-coobservation-not-formal-strategy-resonance',
          'patternOrder':IDS,'horizons':HS,'matrix':rows,'combinations':results,
          'sourceFamily':{'id':'one-tencent-600000-sealed-OHLCV-batch-20261130','distinctFamilies':1,
                          'archiveRunId':values[0]['originalArchive']['runId'],
                          'normalizedInputFingerprint':values[0]['input']['normalizedInputFingerprint'],
                          'sourceStatus':'observed-unverified',
                          'license':'existing user-authorized local public-source research; continuous/commercial rights not certified; no acquisition',
                          'independentEvidenceCount':None,'combinedScore':None,'probability':None,'rankingModified':False},
          'sourceFirstKnownAt':1796043917596,'analysisCutoff':1796043950783,'priceBasis':'unadjusted','dataLayer':'price-only-unverified',
          'formalFourSampleClasses':values[0]['formalFourSampleClasses'],'independentMatureFormalEffectSamples':0,
          'execution':{'pairs':10,'triples':10,'combinationDateRows':2400,'existingPriceLabelsReused':600,
                       'newMarketSamples':0,'newPriceLabelSamples':0,'shapeFormulaRuns':0,'javascriptRuns':0},
          'limitations':['all patterns share one stock/window/source; these are overlapping and dependent descriptive observations',
                         'complete-case groups and baselines have different date distributions; no incremental value, probability, causal or ranking conclusion',
                         'unadjusted close changes are not executable/total returns; corporate actions/dividends/fees/liquidity/historical security status unverified',
                         'old cutoff labels outside Nov30 remain absent; this does not mean dates have not arrived by Dec11',
                         'original33 whole formal-strategy resonance and original41 samples remain not evaluated'],
          'canTrade':False,'canNotify':False,'productionChanged':False}
    fingerprint=sha(canonical(body));store(HERE/(prefix+'-result.json'),{**body,'resultBodySha256':fingerprint})
    print(json.dumps({'state':'completed-fixed-combination-description','combinations':20,'pairs':10,'triples':10,
                      'shapeFormulaRuns':0,'newLabelSamples':0,'resultBodySha256':fingerprint,
                      'nonzeroIntersections':[{'ids':c['ids'],'n':c['allMatchedFormations']} for c in results if c['allMatchedFormations']]}))


if __name__=='__main__':main()
