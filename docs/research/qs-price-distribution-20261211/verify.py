"""Independent arithmetic on one pinned archive; no source or effect certification.

Uses Decimal close-price text and Python standard-library statistics. Does not
import a JavaScript calculator, rerun the JS study, acquire data, replay a
strategy, send a message or alter the source/result/plan files.
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, localcontext
import gzip
import hashlib
import json
import math
from pathlib import Path
import statistics
import subprocess

FOLDER=Path(__file__).resolve().parent
ROOT=FOLDER.parents[2]
ARCHIVE=ROOT/'docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz'
PACKED_SHA='5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8'
RAW_SHA='2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67'
# Fixed before calculation, not selected to make any comparison pass.
ABSOLUTE_TOLERANCE_PCT_POINTS=1e-12
SHANGHAI=timezone(timedelta(hours=8))
sha=lambda raw:hashlib.sha256(raw).hexdigest()


def require(condition,message):
    if not condition:
        raise ValueError('Independent price-distribution verification failed: '+message)


def finite_number(value):
    return type(value) in (int,float) and math.isfinite(value)


def strict_json(raw,**kwargs):
    def object_pairs(pairs):
        result={}
        for key,value in pairs:
            if key in result:
                raise ValueError('duplicate JSON key: '+key)
            result[key]=value
        return result
    return json.loads(raw,object_pairs_hook=object_pairs,
                      parse_constant=lambda value:(_ for _ in ()).throw(ValueError('non-finite JSON: '+value)),**kwargs)


def decimal_type7(sorted_values,probability):
    position=Decimal(len(sorted_values)-1)*probability
    lower=int(position)
    weight=position-lower
    upper=min(lower+1,len(sorted_values)-1)
    return sorted_values[lower]+weight*(sorted_values[upper]-sorted_values[lower])


def floating_type7(sorted_values,probability):
    position=(len(sorted_values)-1)*probability
    lower=math.floor(position)
    weight=position-lower
    return sorted_values[lower]*(1-weight)+sorted_values[math.ceil(position)]*weight


def moving_block_interval(values,*,block_length,seed,replications,confidence):
    # State resets to the same declared seed for EACH declared block length.
    # Every block retains the original temporal order and wraps at the end.
    state=seed
    estimates=[]
    size=len(values)
    for _ in range(replications):
        sample=[]
        while len(sample)<size:
            state=(1664525*state+1013904223)&0xffffffff
            start=(state*size)//4294967296
            take=min(block_length,size-len(sample))
            sample.extend(values[(start+offset)%size] for offset in range(take))
        estimates.append(statistics.fmean(sample))
    estimates.sort()
    return [floating_type7(estimates,(1-confidence)/2),
            floating_type7(estimates,(1+confidence)/2)]



# The result describes this immutable historical calculation, not whatever
# unrelated changes are later made elsewhere in the same source file.
HISTORICAL_METHOD_COMMIT='bbc2b02b61b7b5792309981d4889acec6549b351'
METHOD_NAMES={'return-distribution.js','evolution-research-statistics.js','close-sequence-research.js'}
HISTORICAL_PATHS={'V6_BO/src/core/'+name for name in METHOD_NAMES}|{'V6_BO/config/research-calendar-2026.json'}


def historical_blob(relative):
    require(relative in HISTORICAL_PATHS,'historical method path outside fixed allowlist')
    result=subprocess.run(['git','--no-replace-objects','-C',str(ROOT),'show',
                           HISTORICAL_METHOD_COMMIT+':'+relative],capture_output=True,timeout=10)
    require(result.returncode==0,'fixed historical Git object unavailable; check out the original research commit, never rebind to current source')
    return result.stdout


def verify_method_identity(sources):
    require(type(sources) is dict and set(sources)==METHOD_NAMES,'complete historical method identity set')
    for name,digest in sources.items():
        require(type(digest) is str and len(digest)==64 and
                sha(historical_blob('V6_BO/src/core/'+name))==digest,
                'recorded historical JS implementation identity '+name)
    return HISTORICAL_METHOD_COMMIT


def main():
    plan_raw=(FOLDER/'plan.json').read_bytes()
    result_raw=(FOLDER/'result.json').read_bytes()
    plan=strict_json(plan_raw)
    result=strict_json(result_raw)
    packed=ARCHIVE.read_bytes()
    require(sha(packed)==PACKED_SHA,'compressed archive SHA')
    source_raw=gzip.decompress(packed)
    require(sha(source_raw)==RAW_SHA==plan['sourceArchiveSha256'],'original archive SHA')
    # Decimal consumes original JSON number tokens, without an intervening
    # binary float parse or a vendor re-fetch.
    event=strict_json(source_raw,parse_float=Decimal)
    bars=event['data']['bars']
    require(event['kind']=='analysis' and len(bars)==120,'original analysis and bar count')
    require(event['data']['symbol']=='600000' and event['data']['provider']=='tencent' and event['data']['priceBasis']=='unadjusted','source identity')
    require(plan['researchId']=='QS-PRICE-DISTRIBUTION-01' and result['researchId']==plan['researchId'],'research identity')
    require(result['plan']==plan and result['planSha256']==sha(plan_raw),'exact plan/result binding')
    require(plan['blockLengths']==[1,5,10] and plan['seed']==20261211 and plan['replications']==1000 and plan['confidence']==.95,'all predeclared bootstrap settings')
    require(plan['quantiles']==[0,.05,.25,.5,.75,.95,1] and plan['classificationThreshold']==0,'predeclared quantiles and sign threshold')
    require(plan['stationarityAssumedNotVerified'] is True and plan['multipleScenariosAreNotIndependentEvidence'] is True and plan['sourceAuthentication'] is False and plan['predictionOrStrategyCertification'] is False,'plan uncertainty boundaries')
    require(result['researchOnly'] is True and all(result[key] is False for key in ('canTrade','canNotify','autoPromotion','sourceIndependentlyAuthenticated')) and result['networkCalls']==0,'research permissions and authentication limits')
    source=result['source']
    require(source['runId']==event['hash'] and source['archiveSha256']==RAW_SHA and source['receivedAt']==event['recordedAt'],'source receipt identity')
    require(source['symbol']=='600000' and source['provider']=='tencent' and source['priceBasis']=='unadjusted' and source['status']=='source-observation-unverified' and source['supplierFinalityConfirmed'] is False,'unverified source remains unverified')
    cutoff=result['clocks']['originalResearchCutoff']
    require(cutoff==1796043998199 and result['clocks']['retrospective'] is True,'original cutoff and retrospective status')
    require(event['recordedAt']<=cutoff,'archive receipt before query cutoff')
    receipts=[]
    previous=None
    for bar in bars:
        parsed=date.fromisoformat(bar['date'])
        require(parsed.isoformat()==bar['date'] and (previous is None or parsed>previous),'strict original bar dates')
        previous=parsed
        o,h,l,c=(Decimal(bar[key]) for key in ('open','high','low','close'))
        require(all(value.is_finite() and value>0 for value in (o,h,l,c)) and l<=min(o,c)<=max(o,c)<=h,'finite positive consistent OHLC')
        require(Decimal(bar['volume']).is_finite() and Decimal(bar['volume'])>0,'observed positive volume')
        close_at=int(datetime.combine(parsed,datetime.min.time(),SHANGHAI).replace(hour=15).timestamp()*1000)
        known=[]
        for key in ('availableAt','knownAt','firstKnownAt','receivedAt','recordedAt','retrievedAt','observedAt','sourceTimestamp','quoteAt','revisedAt'):
            if key not in bar or key in ('sourceTimestamp','quoteAt') and bar[key] is None:
                continue
            require(type(bar[key]) is int and close_at<=bar[key]<=cutoff,'source bar clock '+key)
            if key in ('availableAt','knownAt','firstKnownAt','receivedAt','recordedAt','retrievedAt'):
                known.append(bar[key])
        require(known,'actual receipt clock required')
        receipts.append(max(known))
        require(all(bar.get(key,True) is True for key in ('complete','closed','isClosed','final')),'complete source version')
        require(not any(bar.get(key) is True for key in ('retracted','sourceConflict','adjustmentEvent','corporateAction','suspended')),'withdrawn/conflicting version cannot certify a path')
    require(source['from']==bars[0]['date'] and source['to']==bars[-1]['date'],'source date scope')
    coverage=result['coverage']
    require(coverage['providedBars']==coverage['admittedBars']==120 and coverage['excludedBars']==0 and coverage['providedDateAdjacencies']==119 and coverage['firstBarIsReference'] is True,'complete supplied-window denominator')
    require(coverage['missingExchangeSessions'] is None and coverage['exchangeCoverageCertified'] is False and coverage['independentMatureEffectSamples']==0 and coverage['independenceEstablished'] is False,'no invented external coverage or independence')
    errors={}
    def compare(name,actual,expected):
        require(finite_number(actual),'finite result '+name)
        error=abs(actual-float(expected))
        errors[name]=error
        require(error<=ABSOLUTE_TOLERANCE_PCT_POINTS,name+' arithmetic differs')
    with localcontext() as context:
        context.prec=50
        values=[Decimal(100)*(Decimal(later['close'])-Decimal(earlier['close']))/Decimal(earlier['close']) for earlier,later in zip(bars,bars[1:])]
        ordered=sorted(values)
        stat=result['statistics']
        require(stat['unit']==plan['unit'],'units')
        compare('meanPctPoints',stat['meanPctPoints'],statistics.mean(values))
        probabilities=['0','0.05','0.25','0.5','0.75','0.95','1']
        require(set(stat['quantiles'])==set(probabilities),'all declared quantiles retained')
        for probability in probabilities:
            compare('quantile/'+probability,stat['quantiles'][probability],decimal_type7(ordered,Decimal(probability)))
        compare('returnIqrPctPoints',stat['returnIqrPctPoints'],decimal_type7(ordered,Decimal('.75'))-decimal_type7(ordered,Decimal('.25')))
        compare('returnPopulationSdPctPoints',stat['returnPopulationSdPctPoints'],statistics.pstdev(values))
        counts={'positive':sum(value>0 for value in values),'negative':sum(value<0 for value in values),'unchanged':sum(value==0 for value in values)}
        require(sum(counts.values())==119 and all(type(stat[key]) is int and stat[key]==value for key,value in counts.items()),'strict positive/negative/zero counts')
        bounds=[lambda x:x<-5,lambda x:-5<=x<-2,lambda x:-2<=x<-1,lambda x:-1<=x<0,lambda x:x==0,lambda x:0<x<=1,lambda x:1<x<=2,lambda x:2<x<=5,lambda x:x>5]
        histogram=[{'interval':label,'count':sum(accept(value) for value in values)} for label,accept in zip(plan['histogramIntervals'],bounds)]
        require(stat['histogram']==histogram and sum(row['count'] for row in histogram)==119,'all histogram mass and endpoint conventions')
        require(len(result['conditionalMeanIntervals'])==3,'no omitted bootstrap scenarios')
        intervals=[]
        temporal_values=[float(value) for value in values]
        for row,length in zip(result['conditionalMeanIntervals'],plan['blockLengths']):
            require(row['blockLength']==length and row['seed']==plan['seed'] and row['replications']==plan['replications'] and row['confidence']==plan['confidence'] and row['observations']==119 and row['method']=='circular-moving-block-percentile','bootstrap settings/identity')
            require(len(row['interval'])==2,'interval cardinality')
            expected=moving_block_interval(temporal_values,block_length=length,seed=plan['seed'],replications=plan['replications'],confidence=plan['confidence'])
            for index in (0,1):
                compare(f'bootstrap/{length}/{index}',row['interval'][index],expected[index])
            compare(f'bootstrap/{length}/estimate',row['estimate'],statistics.mean(values))
            intervals.append({'blockLength':length,'interval':expected})
        observed=[(value,bars[index]['date'],bars[index+1]['date']) for index,value in enumerate(values)]
        require(result['extremes']['classification']=='observed-price-changes-not-strategy-outcomes','extremes are not strategy labels')
        for direction,ordered_extremes in (('lowest',sorted(observed,key=lambda item:(item[0],item[2]))),('highest',sorted(observed,key=lambda item:(-item[0],item[2])))):
            rows=result['extremes'][direction]
            require(len(rows)==2,'extreme examples count')
            for index,(row,(value,start,end)) in enumerate(zip(rows,ordered_extremes[:2])):
                require(row['from']==start and row['to']==end,'original extreme dates')
                compare(f'extreme/{direction}/{index}',row['value'],value)
    verify_method_identity(result['methodSources'])
    calendar_raw=historical_blob('V6_BO/config/research-calendar-2026.json')
    calendar=strict_json(calendar_raw)
    gate=result['sequenceGate']
    if gate['status']=='descriptive-only':
        require(gate['calendarSha256']==sha(calendar_raw),'bundled calendar identity')
        supplied_dates=[bar['date'] for bar in bars]
        internal_sessions=[row['date'] for row in calendar['sessions'] if row['open'] and supplied_dates[0]<=row['date']<=supplied_dates[-1]]
        require(internal_sessions==supplied_dates,'bundled calendar/supplied date consistency')
        calendar_time=calendar.get('firstObservedAt',calendar.get('observedAt',calendar.get('metadata',{}).get('observedAt')))
        calendar_known=int(datetime.fromisoformat(calendar_time.replace('Z','+00:00')).timestamp()*1000)
        require(calendar_known<=cutoff and gate['firstAvailableAt']==max(calendar_known,*receipts),'first internal sequence availability')
    else:
        require(gate['status']=='not-evaluated' and isinstance(gate.get('reason'),str) and bool(gate['reason']),'sequence gate failure must remain explicit')
    receipt={'schemaVersion':1,'researchId':result['researchId'],'status':'arithmetic-reproduced-on-supplied-archive',
             'resultSha256':sha(result_raw),'resultBytes':len(result_raw),'planSha256':sha(plan_raw),
             'sourceArchiveSha256':RAW_SHA,'compressedSourceSha256':PACKED_SHA,'sourceRunId':event['hash'],
             'returnObservations':119,'inputPriceParse':'Python json numeric tokens to Decimal, precision 50',
             'independentMethods':['Decimal sign/zero and half-open histogram mass','Decimal Type-7 quantiles and IQR','Python statistics.mean/pstdev population standard deviation','Python LCG32 original-order circular moving-block percentile','all declared lengths 1/5/10 retained; no winner selection'],
             'absoluteTolerancePctPoints':ABSOLUTE_TOLERANCE_PCT_POINTS,'maximumAbsoluteErrorPctPoints':max(errors.values()),'absoluteErrorsPctPoints':errors,
             'counts':counts,'histogram':histogram,'independentlyCalculatedIntervals':intervals,
             'calendarCheck':{'scope':'bundled-research-calendar-consistency-only','status':gate['status'],'externalExchangeCalendarCertified':False},
             'sourceIndependentlyAuthenticated':False,'stationarityVerified':False,'sampleIndependenceCertified':False,
             'intervalCoverageCertified':False,'predictionOrStrategyCertification':False,'causalEffectVerified':False,
             'networkCalls':0,'canTrade':False,'canNotify':False}
    (FOLDER/'independent.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'researchId':receipt['researchId'],'status':receipt['status'],'returnObservations':119,
                      'maximumAbsoluteErrorPctPoints':receipt['maximumAbsoluteErrorPctPoints'],'sourceIndependentlyAuthenticated':False,
                      'intervalCoverageCertified':False,'networkCalls':0},ensure_ascii=False,indent=2))


if __name__=='__main__':
    main()
