"""Independent one-window price/volume arithmetic, without JavaScript execution.

Decimal parses source close and volume text; math.log1p and centered Pearson
covariance use Python's standard library. This does not authenticate vendor
facts, historical daily availability, stationarity or a predictive/causal effect.
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, localcontext
import gzip
import hashlib
import json
import math
from pathlib import Path
import statistics

FOLDER=Path(__file__).resolve().parent
ROOT=FOLDER.parents[2]
SOURCE_BASE=Path('docs/validation/fayo-intelligence-quality-20261130/live-intake')
SOURCE_HASHES={
    str(SOURCE_BASE/'history-response.json'):'26132842d5b3568f8c8b9a6e195ea893faf0cb2895153299915ad52d11c6647b',
    str(SOURCE_BASE/'receipt.json'):'d7f00861665ef25bf343cb4f75d5d02ca0e9e96b7537dd16885e417698449574',
    str(SOURCE_BASE/'archive/000001.json.gz'):'5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8',
}
RAW_SHA='2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67'
POINT_TOLERANCE=1e-12
ROUNDED_CORRELATION_TOLERANCE=5e-6
SHANGHAI=timezone(timedelta(hours=8))
sha=lambda raw:hashlib.sha256(raw).hexdigest()


def require(condition,message):
    if not condition:
        raise ValueError('Independent price-volume verification failed: '+message)


def strict_json(raw,**kwargs):
    def pairs(items):
        output={}
        for key,value in items:
            if key in output:
                raise ValueError('duplicate JSON key: '+key)
            output[key]=value
        return output
    return json.loads(raw,object_pairs_hook=pairs,
                      parse_constant=lambda value:(_ for _ in ()).throw(ValueError('non-finite JSON: '+value)),**kwargs)


def finite_number(value):
    return type(value) in (int,float) and math.isfinite(value)


def main():
    plan_bytes=(FOLDER/'plan.json').read_bytes()
    audit_bytes=(FOLDER/'source-audit.json').read_bytes()
    result_bytes=(FOLDER/'result.json').read_bytes()
    plan,audit,result=(strict_json(raw) for raw in (plan_bytes,audit_bytes,result_bytes))
    source_bytes={name:(ROOT/name).read_bytes() for name in SOURCE_HASHES}
    for name,expected in SOURCE_HASHES.items():
        require(sha(source_bytes[name])==expected,'pinned original file '+name)
    require({item['path'] for item in audit['files']}==set(SOURCE_HASHES) and len(audit['files'])==3,'source-audit file set')
    for item in audit['files']:
        raw=source_bytes[item['path']]
        require(item['sha256']==sha(raw) and item['bytes']==len(raw),'audit SHA/bytes '+item['path'])
    packed=source_bytes[str(SOURCE_BASE/'archive/000001.json.gz')]
    archive=gzip.decompress(packed)
    require(sha(archive)==RAW_SHA==plan['sourceArchiveSha256'],'original analysis SHA')
    archive_entry=next(item for item in audit['files'] if item['path'].endswith('.gz'))
    require(archive_entry['decompressedBytes']==len(archive) and archive_entry['decompressedSha256']==RAW_SHA,'audit decompressed identity')
    event=strict_json(archive,parse_float=Decimal)
    original=strict_json(source_bytes[str(SOURCE_BASE/'history-response.json')],parse_float=Decimal)
    original_receipt=strict_json(source_bytes[str(SOURCE_BASE/'receipt.json')])
    raw_rows=original['data']['sh600000']['day']
    bars=event['data']['bars']
    require(event['kind']=='analysis' and len(bars)==len(raw_rows)==120,'source rows and analysis')
    require(event['data']['symbol']=='600000' and event['data']['provider']=='tencent' and event['data']['priceBasis']=='unadjusted','original instrument/provider/basis')
    require(plan['researchId']=='QS-PRICE-VOLUME-01' and result['researchId']==plan['researchId'] and result['plan']==plan and result['planSha256']==sha(plan_bytes),'plan/result identity')
    require(plan['factorId']=='price_volume_corr20' and plan['expectedPairs']==20 and plan['expectedReferenceDate']=='2026-11-02' and plan['expectedLastDate']=='2026-11-30' and plan['declaredBeforeCalculation'] is True,'declared fixed factor and window')
    require(audit['classification']=='source-byte-and-unit-mapping-audit-not-market-statistics' and audit['researchOnly'] is True and all(audit[key] is False for key in ('canTrade','canNotify','productionWeightsChanged')),'source audit boundaries')
    require(audit['units']=={'price':'CNY','volume':'shares','sourceVolume':'lots-of-100-shares','volumeMultiplier':100,'amount':None},'fixed source units')
    history=original_receipt['history']
    require(history['units']==audit['units'] and history['rawHash']==SOURCE_HASHES[str(SOURCE_BASE/'history-response.json')] and history['source']=='tencent' and history['provider']=='tencent' and history['priceBasis']=='unadjusted' and history['status']=='observed-unverified' and history['sourceTimestamp'] is None,'original acquisition/unit receipt')
    require(audit['source']['sourceStatus']=='observed-unverified' and audit['source']['supplierFinalityConfirmed'] is False and audit['source']['sourceIndependentlyAuthenticated'] is False,'audit is not vendor authentication')
    require(result['researchOnly'] is True and all(result[key] is False for key in ('canTrade','canNotify','weightsChanged','autoPromotion','sourceIndependentlyAuthenticated')) and result['networkCalls']==0,'research-only permissions')
    source=result['source']
    require(source['archive']==str(SOURCE_BASE/'archive/000001.json.gz') and source['archiveSha256']==RAW_SHA and source['compressedSha256']==sha(packed) and source['runId']==event['hash'] and source['receivedAt']==event['recordedAt'],'result source binding')
    require(source['sourceAuditSha256']==sha(audit_bytes) and source['volumeMappingSource']=='source-audit.json' and source['volumeUnit']=='shares','unit audit binding')
    require(source['symbol']=='600000' and source['provider']=='tencent' and source['priceBasis']=='unadjusted' and source['sourceTimestamp'] is None and source['supplierFinalityConfirmed'] is False,'result source identity/limits')
    clocks=result['clocks']
    require(clocks['originalResearchCutoff']==1796043998199 and clocks['retrospective'] is True and clocks['historicallyDailyAvailable'] is False,'original cutoff, no historical backfill')
    cutoff=clocks['originalResearchCutoff']
    require(event['recordedAt']<=cutoff and history['retrievedAt']<=event['recordedAt'],'acquisition/archive before query')
    volume_differences=0
    close_text=[]
    share_counts=[]
    observed_known=[]
    prior=None
    with localcontext() as context:
        context.prec=50
        for row,bar in zip(raw_rows,bars):
            require(len(row)>=6 and row[0]==bar['date'],'exact source date match')
            day=date.fromisoformat(bar['date'])
            require(day.isoformat()==bar['date'] and (prior is None or day>prior),'strict source date order')
            prior=day
            raw_o,raw_c,raw_h,raw_l=(Decimal(row[index]) for index in (1,2,3,4))
            require(all(value.is_finite() and value>0 for value in (raw_o,raw_c,raw_h,raw_l)) and raw_l<=min(raw_o,raw_c)<=max(raw_o,raw_c)<=raw_h,'valid original OHLC')
            require(all(Decimal(bar[key])==value for key,value in zip(('open','close','high','low'),(raw_o,raw_c,raw_h,raw_l))),'exact raw/archive OHLC mapping')
            lots=Decimal(row[5])
            shares=lots*Decimal(100)
            require(lots.is_finite() and lots>0 and shares==shares.to_integral_value() and 0<shares<=2**53-1,'positive source volume in fixed shares unit')
            if shares!=Decimal(bar['volume']):
                volume_differences+=1
            share_counts.append(int(shares))
            close_text.append(raw_c)
            close_at=int(datetime.combine(day,datetime.min.time(),SHANGHAI).replace(hour=15).timestamp()*1000)
            local=[]
            for key in ('availableAt','knownAt','firstKnownAt','receivedAt','recordedAt','retrievedAt','observedAt','sourceTimestamp','quoteAt','revisedAt'):
                if key not in bar or key in ('sourceTimestamp','quoteAt') and bar[key] is None:
                    continue
                require(type(bar[key]) is int and close_at<=bar[key]<=cutoff,'valid source bar clock '+key)
                if key in ('availableAt','knownAt','firstKnownAt','receivedAt','recordedAt','retrievedAt'):
                    local.append(bar[key])
            require(bool(local),'declared actual local receipt')
            observed_known.append(max(local))
            require(all(bar.get(key,True) is True for key in ('complete','closed','isClosed','final')) and not any(bar.get(key) is True for key in ('retracted','sourceConflict','corporateAction','adjustmentEvent','suspended')),'complete non-conflicting version')
        require(volume_differences==0==audit['checks']['volumeMappingDifferences'],'every raw lot to archive shares mapping')
        require(audit['checks']['rawRows']==audit['checks']['archiveBars']==audit['checks']['rawUniqueDates']==audit['checks']['positiveSafeIntegerVolumeRows']==120 and audit['checks']['missingDateMatches']==0 and audit['checks']['missingVolumeRows']==0,'actual audit denominators')
        require(audit['checks']['missingAmountRows']==sum('amount' not in bar or bar['amount'] is None for bar in bars)==120,'missing amount is not fabricated')
        require(audit['clocks']['archiveKnownAtValues']==sorted(set(observed_known)) and history['retrievedAt']==observed_known[0],'same bundle receipt, not per-day knowledge')
        require(audit['window']['contiguousExchangeCalendarCertified'] is False and audit['window']['expectedExchangeSessions'] is None,'audit has no external contiguous-session certification')
        window=bars[-21:]
        close_window=close_text[-21:]
        volume_window=share_counts[-21:]
        require(window[0]['date']==plan['expectedReferenceDate'] and window[-1]['date']==plan['expectedLastDate'],'exact declared final window')
        ratios=[later/earlier-Decimal(1) for earlier,later in zip(close_window,close_window[1:])]
        x=[float(value) for value in ratios]
        y=[math.log1p(volume) for volume in volume_window[1:]]
        x_mean=statistics.fmean(x)
        y_mean=statistics.fmean(y)
        centered_x=[value-x_mean for value in x]
        centered_y=[value-y_mean for value in y]
        covariance_sum=math.fsum(a*b for a,b in zip(centered_x,centered_y))
        x_square_sum=math.fsum(value*value for value in centered_x)
        y_square_sum=math.fsum(value*value for value in centered_y)
        require(x_square_sum>0 and y_square_sum>0,'non-degenerate centered pair variation')
        pearson=covariance_sum/math.sqrt(x_square_sum*y_square_sum)
        metric=result['metric']
        require(metric['id']==plan['factorId'] and metric['status']=='derived-historical' and metric['unit']=='dimensionless' and metric['decimalPlaces']==5 and metric['comparison']==0 and finite_number(metric['value']) and -1<=metric['value']<=1,'reported factor identity/range')
        metric_error=abs(metric['value']-pearson)
        require(metric_error<=ROUNDED_CORRELATION_TOLERANCE,'five-place rounded Pearson value')
        points=result['points']
        require(len(points)==20,'all 20 predeclared scatter pairs')
        errors=[]
        for index,(row,ratio,centered_volume) in enumerate(zip(points,ratios,centered_y)):
            require(row['referenceDate']==window[index]['date'] and row['date']==window[index+1]['date'],'point date pairing')
            require(finite_number(row['returnPctPoints']) and finite_number(row['centeredLogVolume']),'finite scatter coordinates')
            return_error=abs(row['returnPctPoints']-float(Decimal(100)*ratio))
            volume_error=abs(row['centeredLogVolume']-centered_volume)
            require(return_error<=POINT_TOLERANCE and volume_error<=POINT_TOLERANCE,'individual plotted coordinate')
            errors.append({'date':row['date'],'returnPctPointsAbsoluteError':return_error,'centeredLogVolumeAbsoluteError':volume_error})
    coverage=result['coverage']
    require(coverage['providedBars']==coverage['calculatorAdmissionBars']==120 and coverage['windowBars']==21 and coverage['providedDatePairs']==coverage['expectedPairs']==20 and coverage['excludedPairs']==0,'window/pair counts')
    require(coverage['referenceDate']==window[0]['date'] and coverage['from']==window[1]['date'] and coverage['to']==window[-1]['date'],'result coverage dates')
    require(coverage['missingExchangeSessions'] is None and coverage['exchangeCoverageCertified'] is False and coverage['independentMatureEffectSamples']==0,'no invented exchange coverage or forward effects')
    method=result['method']
    require(method['module']=='V6_BO/src/strategy/quality-volume-reversal-research.js' and method['moduleSha256']==sha((ROOT/method['module']).read_bytes()),'recorded original calculator identity')
    require(method['diagnosticCallCount']==1 and method['strategyReplayCount']==0 and method['strategyVerdictsRetained'] is False and method['otherInternalDiagnosticsNotEvaluatedForPerformance'] is True,'reported finite diagnostic scope')
    uncertainty=result['uncertainty']
    require(uncertainty['confidenceInterval'] is None and uncertainty['pValue'] is None and uncertainty['sampleIndependenceEstablished'] is False,'no unsupported inferential output')
    receipt={'schemaVersion':1,'researchId':result['researchId'],'status':'arithmetic-reproduced-on-supplied-archive',
             'resultSha256':sha(result_bytes),'resultBytes':len(result_bytes),'planSha256':sha(plan_bytes),'sourceAuditSha256':sha(audit_bytes),
             'sourceArchiveSha256':RAW_SHA,'compressedSourceSha256':sha(packed),'sourceRunId':event['hash'],
             'implementation':'Python Decimal source OHLC/volume text (precision 50), math.log1p(shares), fmean/fsum centered Pearson covariance',
             'sourceVolumeMapping':{'sourceRows':120,'volumeMultiplier':100,'volumeUnit':'shares','mappingDifferences':volume_differences,'vendorUnitExternallyAuthenticated':False},
             'fixedWindow':{'referenceDate':window[0]['date'],'from':window[1]['date'],'to':window[-1]['date'],'pairs':20},
             'independentPearsonFullPrecision':pearson,'reportedFiveDecimalValue':metric['value'],'correlationAbsoluteError':metric_error,
             'correlationRoundingTolerance':ROUNDED_CORRELATION_TOLERANCE,'pointAbsoluteTolerance':POINT_TOLERANCE,
             'maximumReturnPctPointsAbsoluteError':max(row['returnPctPointsAbsoluteError'] for row in errors),
             'maximumCenteredLogVolumeAbsoluteError':max(row['centeredLogVolumeAbsoluteError'] for row in errors),'coordinateAbsoluteErrors':errors,
             'sourceIndependentlyAuthenticated':False,'historicalDailyAvailabilityCertified':False,'exchangeCalendarCertified':False,
             'sampleIndependenceCertified':False,'icOrPredictionCertified':False,'causalEffectVerified':False,'strategyReturnCertified':False,
             'networkCalls':0,'canTrade':False,'canNotify':False}
    (FOLDER/'independent.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({key:receipt[key] for key in ('researchId','status','independentPearsonFullPrecision','reportedFiveDecimalValue','correlationAbsoluteError','maximumReturnPctPointsAbsoluteError','maximumCenteredLogVolumeAbsoluteError','sourceIndependentlyAuthenticated','networkCalls')},ensure_ascii=False,indent=2))


if __name__=='__main__':
    main()
