"""Independent Decimal comparison of two pinned archived OHLC versions.

No JavaScript execution, data acquisition, volume/capacity comparison, strategy
replay or dependency installation. Exact equality is distinct from the fixed
floating-point tolerances used to check already-derived numeric fields.
"""
import base64
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, localcontext
import gzip
import hashlib
import json
import math
from pathlib import Path

FOLDER=Path(__file__).resolve().parent
ROOT=FOLDER.parents[2]
SINA_HISTORY='docs/validation/fayo-strategy-comparison-20261128/history.json'
SINA_RECEIPT='docs/validation/fayo-strategy-comparison-20261128/source-receipt.json'
TENCENT_RESPONSE='docs/validation/fayo-intelligence-quality-20261130/live-intake/history-response.json'
TENCENT_RECEIPT='docs/validation/fayo-intelligence-quality-20261130/live-intake/receipt.json'
TENCENT_ARCHIVE='docs/validation/fayo-intelligence-quality-20261130/live-intake/archive/000001.json.gz'
PINNED={
    SINA_HISTORY:'f63d4657effefad28c0dbd4a864bf93dbde65c31df82b449edea9d464d203ba5',
    SINA_RECEIPT:'042fd41c068be02d11110510239b1e507fc8385e65c13619867fb760dd490e5a',
    TENCENT_RESPONSE:'26132842d5b3568f8c8b9a6e195ea893faf0cb2895153299915ad52d11c6647b',
    TENCENT_RECEIPT:'d7f00861665ef25bf343cb4f75d5d02ca0e9e96b7537dd16885e417698449574',
    TENCENT_ARCHIVE:'5466fe090d9829b892fc4a9078f7d003e50319618133cce2bfdebd0187a243f8',
}
SINA_RAW_SHA='897cc0471978459dca8f1f2d0f191fd9c77ad7a4d76f0b30e0f2ab6b645b1bf3'
TENCENT_RAW_SHA='2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67'
FIELDS=('open','high','low','close')
ABSOLUTE_CNY_TOLERANCE=1e-12
ABSOLUTE_RELATIVE_PCT_TOLERANCE=1e-10
SHANGHAI=timezone(timedelta(hours=8))
sha=lambda raw:hashlib.sha256(raw).hexdigest()


def require(condition,message):
    if not condition:
        raise ValueError('Independent source-comparison verification failed: '+message)


def strict_json(raw,**kwargs):
    def pairs(items):
        result={}
        for key,value in items:
            if key in result:
                raise ValueError('duplicate JSON key: '+key)
            result[key]=value
        return result
    return json.loads(raw,object_pairs_hook=pairs,
                      parse_constant=lambda value:(_ for _ in ()).throw(ValueError('non-finite JSON: '+value)),**kwargs)


def decimal_price(value):
    require(not isinstance(value,bool),'price cannot be boolean')
    price=Decimal(value)
    require(price.is_finite() and price>0,'positive finite original price')
    return price


def type7(values,probability):
    values=sorted(values)
    position=Decimal(len(values)-1)*probability
    lower=int(position)
    weight=position-lower
    return values[lower]+weight*(values[min(lower+1,len(values)-1)]-values[lower])


def assert_date_order(rows,key):
    previous=None
    for row in rows:
        parsed=date.fromisoformat(row[key])
        require(parsed.isoformat()==row[key] and (previous is None or parsed>previous),'strict unique original dates')
        previous=parsed


def validate_bar_clock(bar,received_at):
    close_at=int(datetime.combine(date.fromisoformat(bar['date']),datetime.min.time(),SHANGHAI).replace(hour=15).timestamp()*1000)
    require(type(bar['knownAt']) is int and bar['knownAt']==received_at and bar['knownAt']>=close_at,'original whole-package receipt clock')
    require(all(bar.get(key,True) is True for key in ('complete','closed','isClosed','final')) and not any(bar.get(key) is True for key in ('retracted','sourceConflict','adjustmentEvent','corporateAction','suspended')),'complete non-conflicting price version')


def main():
    plan_bytes=(FOLDER/'plan.json').read_bytes()
    audit_bytes=(FOLDER/'source-audit.json').read_bytes()
    result_bytes=(FOLDER/'result.json').read_bytes()
    plan,audit,result=(strict_json(raw) for raw in (plan_bytes,audit_bytes,result_bytes))
    data={name:(ROOT/name).read_bytes() for name in PINNED}
    require(all(sha(raw)==PINNED[name] for name,raw in data.items()),'all five pinned source-file identities')
    require(len(audit['sourceFiles'])==5 and {item['path'] for item in audit['sourceFiles']}==set(PINNED),'source-audit file set')
    for item in audit['sourceFiles']:
        require(item['bytes']==len(data[item['path']]) and item['sha256']==sha(data[item['path']]),'source-audit bytes/hash '+item['path'])
    sr=strict_json(data[SINA_RECEIPT],parse_float=Decimal)
    sina=strict_json(data[SINA_HISTORY],parse_float=Decimal)
    tr=strict_json(data[TENCENT_RECEIPT],parse_float=Decimal)
    tencent_response=strict_json(data[TENCENT_RESPONSE],parse_float=Decimal)
    require(sr['rawEvidence']['encoding']=='base64','original Sina evidence encoding')
    sina_raw=base64.b64decode(sr['rawEvidence']['data'],validate=True)
    require(len(sina_raw)==12250==sr['rawEvidence']['byteLength'] and sha(sina_raw)==SINA_RAW_SHA==sr['rawHash']==sr['rawEvidence']['sha256'],'original Sina raw bytes/SHA')
    sina_original=strict_json(sina_raw.decode('utf-8',errors='strict'),parse_float=Decimal)['result']['data']
    tencent_raw=gzip.decompress(data[TENCENT_ARCHIVE])
    require(len(tencent_raw)==220957 and sha(tencent_raw)==TENCENT_RAW_SHA,'original Tencent analysis bytes/SHA')
    tencent=strict_json(tencent_raw,parse_float=Decimal)
    require(tencent['kind']=='analysis','Tencent archived analysis kind')
    s_bars=sina['stocks'][0]['bars']
    t_bars=tencent['data']['bars']
    t_raw_rows=tencent_response['data']['sh600000']['day']
    require(len(sina_original)==len(s_bars)==len(sr['stock']['bars'])==len(t_bars)==len(t_raw_rows)==120,'original source and normalized bar counts')
    require(sina['stocks'][0]['symbol']==sr['stock']['symbol']==tencent['data']['symbol']=='600000','same declared security')
    require(sina['provider']==sr['provider']=='sina' and tencent['data']['provider']==tr['history']['provider']=='tencent','original provider identities')
    require(sina['priceBasis']==sr['priceBasis']==tencent['data']['priceBasis']==tr['history']['priceBasis']=='unadjusted','same declared unadjusted basis')
    require(sr['status']==tr['history']['status']=='observed-unverified' and sr['verifiedLive'] is False,'original source status remains unverified')
    require(sr['units']['price']==tr['history']['units']['price']=='CNY' and sr['units']['volumeMultiplier']==1,'declared price units and Sina mapping')
    require(sr['sourceTimestamp'] is None and tr['history']['sourceTimestamp'] is None,'unknown upstream source timestamps')
    require(tr['history']['rawHash']==sha(data[TENCENT_RESPONSE]),'Tencent acquisition response identity')
    require(sina['rawHash']==SINA_RAW_SHA and sr['retrievedAt']==sina['retrievedAt']==1795794481090 and tr['history']['retrievedAt']==1796043917596 and tencent['recordedAt']==1796043950980,'two distinct original acquisition clocks')
    require(sr['stock']['bars']==s_bars,'Sina receipt and retained history tables identical')
    require(audit['plan']['sha256']==sha(plan_bytes) and result['planSha256']==sha(plan_bytes) and result['plan']==plan and result['sourceAuditSha256']==sha(audit_bytes),'plan/audit/result binding')
    require(plan['researchId']==result['researchId']=='QS-PRICE-SOURCE-01' and plan['fields']==list(FIELDS) and plan['expectedCommonDates']==119 and plan['declaredBeforeCalculation'] is True,'fixed declared four-field common-date scope')
    require(audit['sinaRawEvidence']['decodedBytes']==len(sina_raw) and audit['sinaRawEvidence']['decodedSha256']==SINA_RAW_SHA,'Sina raw audit identity')
    require(audit['sinaIdentity']['supplierFactIndependentlyAuthenticated'] is False and audit['tencentIdentity']['sourceFactIndependentlyAuthenticated'] is False and audit['singleSourceMapping']['exchangeCalendarCoverageCertified'] is False,'audit does not authenticate suppliers or exchange coverage')
    require(result['researchOnly'] is True and result['networkCalls']==0 and all(result[key] is False for key in ('sourceIndependentlyAuthenticated','feedIndependenceCertified','canTrade','canNotify','weightsChanged','autoPromotion')),'research-only boundaries')
    require(result['clocks']['retrospective'] is True and result['clocks']['historicallyDailyAvailable'] is False and result['uncertainty']['confidenceInterval'] is None,'no unsupported historical availability or inference')
    require(result['sources']['symbol']=='600000' and result['sources']['priceUnit']=='CNY' and result['sources']['priceBasis']=='unadjusted' and result['sources']['sourceTimestamp'] is None and result['sources']['supplierFinalityConfirmed'] is False and result['sources']['simultaneousSnapshots'] is False,'comparison source scope/units/unknowns')
    for provider,normalized,expected_from,expected_to in (('sina',s_bars,'2026-06-04','2026-11-27'),('tencent',t_bars,'2026-06-05','2026-11-30')):
        assert_date_order(normalized,'date')
        require(result['sources'][provider]['from']==normalized[0]['date']==expected_from and result['sources'][provider]['to']==normalized[-1]['date']==expected_to,'source date extents')
    s_source=result['sources']['sina']
    t_source=result['sources']['tencent']
    require(s_source['path']==SINA_HISTORY and s_source['sha256']==PINNED[SINA_HISTORY] and s_source['receiptPath']==SINA_RECEIPT and s_source['receiptSha256']==PINNED[SINA_RECEIPT] and s_source['rawSha256']==SINA_RAW_SHA and s_source['receivedAt']==sr['retrievedAt'],'Sina result identity')
    require(t_source['archiveSha256']==TENCENT_RAW_SHA and t_source['runId']==tencent['hash'] and t_source['receivedAt']==tr['history']['retrievedAt'] and t_source['analysisRecordedAt']==tencent['recordedAt'],'Tencent result identity')
    assert_date_order(sina_original,'day')
    require([row[0] for row in t_raw_rows]==[bar['date'] for bar in t_bars],'Tencent raw/archive date mapping')
    mappings={'sina':{field:0 for field in FIELDS},'tencent':{field:0 for field in FIELDS}}
    errors_cny=[]
    errors_relative=[]
    def compare(actual,expected,tolerance,errors,label):
        require(type(actual) in (int,float) and math.isfinite(actual),'finite derived value '+label)
        error=abs(Decimal(str(actual))-expected)
        errors.append(float(error))
        require(error<=Decimal(str(tolerance)),'derived arithmetic '+label)
    with localcontext() as context:
        context.prec=50
        source_s={}
        for raw,bar in zip(sina_original,s_bars):
            require(raw['day']==bar['date'],'Sina raw/archive date mapping')
            normalized={field:decimal_price(raw[field]) for field in FIELDS}
            require(normalized['low']<=min(normalized['open'],normalized['close'])<=max(normalized['open'],normalized['close'])<=normalized['high'],'valid original Sina OHLC')
            for field in FIELDS:
                mappings['sina'][field]+=int(normalized[field]!=Decimal(bar[field]))
            # Single-source normalization identity only, never a cross-source
            # volume difference, volume statistic or capacity calculation.
            require(Decimal(raw['volume'])==Decimal(bar['volume']),'Sina raw-to-history volume identity')
            validate_bar_clock(bar,sr['retrievedAt'])
            source_s[raw['day']]=normalized
        source_t={}
        for raw,bar in zip(t_raw_rows,t_bars):
            require(len(raw)>=6,'complete original Tencent row')
            normalized={field:decimal_price(raw[index]) for field,index in (('open',1),('high',3),('low',4),('close',2))}
            require(normalized['low']<=min(normalized['open'],normalized['close'])<=max(normalized['open'],normalized['close'])<=normalized['high'],'valid original Tencent OHLC')
            for field in FIELDS:
                mappings['tencent'][field]+=int(normalized[field]!=Decimal(bar[field]))
            validate_bar_clock(bar,tr['history']['retrievedAt'])
            source_t[raw[0]]=normalized
        require(all(count==0 for provider in mappings.values() for count in provider.values()),'all original OHLC normalization mappings')
        dates=sorted(source_s.keys()&source_t.keys())
        sina_only=sorted(source_s.keys()-source_t.keys())
        tencent_only=sorted(source_t.keys()-source_s.keys())
        require(len(dates)==119 and dates[0]=='2026-06-05' and dates[-1]=='2026-11-27' and sina_only==['2026-06-04'] and tencent_only==['2026-11-30'],'complete fixed intersection and unmatched endpoints')
        coverage=result['coverage']
        require(coverage['sinaProvided']==coverage['tencentProvided']==120 and coverage['expectedCommonDates']==coverage['actualCommonDates']==coverage['effectiveCommonDates']==119 and coverage['fieldComparisons']==476 and coverage['sinaOnlyDates']==sina_only and coverage['tencentOnlyDates']==tencent_only and coverage['excludedMalformedRows']==coverage['missingComparedValues']==0,'supplied source/intersection denominators')
        require(coverage['missingExchangeSessions'] is None and coverage['independentMatureEffectSamples']==0,'no invented calendar or independent effects')
        rows=result['rows']
        require(len(rows)==119 and [row['date'] for row in rows]==dates,'all 119 complete derived rows in original date order')
        exact_differences={field:[] for field in FIELDS}
        relative={field:[] for field in FIELDS}
        for day,row in zip(dates,rows):
            require(set(row['deltaCny'])==set(FIELDS) and set(row['absoluteRelativePct'])==set(FIELDS),'complete four-field row')
            for field in FIELDS:
                difference=source_t[day][field]-source_s[day][field]
                relative_difference=Decimal(100)*abs(difference)/source_s[day][field]
                exact_differences[field].append(difference)
                relative[field].append(relative_difference)
                compare(row['deltaCny'][field],difference,ABSOLUTE_CNY_TOLERANCE,errors_cny,'row/'+day+'/'+field)
                compare(row['absoluteRelativePct'][field],relative_difference,ABSOLUTE_RELATIVE_PCT_TOLERANCE,errors_relative,'row-relative/'+day+'/'+field)
        require(len(result['summary'])==4 and [item['field'] for item in result['summary']]==list(FIELDS),'all predeclared field summaries')
        exact_counts={}
        for row in result['summary']:
            field=row['field']
            differences=exact_differences[field]
            absolute=[abs(value) for value in differences]
            counts={'equalDates':sum(value==0 for value in differences),'differentDates':sum(value!=0 for value in differences),'tencentHigher':sum(value>0 for value in differences),'tencentLower':sum(value<0 for value in differences)}
            require(row['comparedDates']==119 and all(type(row[key]) is int and row[key]==count for key,count in counts.items()),'exact zero/sign counts, not a tolerance decision')
            require(counts['equalDates']+counts['differentDates']==119 and counts['tencentHigher']+counts['tencentLower']==counts['differentDates'],'exact field count identities')
            exact_counts[field]=counts
            for summary_key,population,tolerance,error_list in (('absoluteDifferenceCny',absolute,ABSOLUTE_CNY_TOLERANCE,errors_cny),('absoluteRelativePct',relative[field],ABSOLUTE_RELATIVE_PCT_TOLERANCE,errors_relative)):
                require(set(row[summary_key])=={'median','p95','max'},'all declared summary statistics')
                for name,value in (('median',type7(population,Decimal('.5'))),('p95',type7(population,Decimal('.95'))),('max',max(population))):
                    compare(row[summary_key][name],value,tolerance,error_list,summary_key+'/'+field+'/'+name)
            reference=dates[next(index for index,value in enumerate(absolute) if value==max(absolute))]
            require(row['largestDifferenceReference']==reference,'first chronological maximum tie reference')
    receipt={'schemaVersion':1,'researchId':result['researchId'],'status':'arithmetic-reproduced-on-supplied-archive',
             'resultSha256':sha(result_bytes),'resultBytes':len(result_bytes),'planSha256':sha(plan_bytes),'sourceAuditSha256':sha(audit_bytes),
             'method':'Python Decimal original source text (precision 50); exact equality/sign classification; independent Type-7 absolute/relative summaries',
             'sourceSha256':{**PINNED,'SinaDecodedResponse':SINA_RAW_SHA,'TencentDecompressedAnalysis':TENCENT_RAW_SHA},
             'normalizationOhlcDifferences':mappings,'commonDates':119,'fieldComparisons':476,'exactCounts':exact_counts,
             'unmatchedEndpoints':{'sina':sina_only,'tencent':tencent_only},
             'absoluteCnyTolerance':ABSOLUTE_CNY_TOLERANCE,'absoluteRelativePctTolerance':ABSOLUTE_RELATIVE_PCT_TOLERANCE,
             'maximumAbsoluteCnyError':max(errors_cny),'maximumAbsoluteRelativePctError':max(errors_relative),
             'derivedNumericValuesChecked':len(errors_cny)+len(errors_relative),
             'largestDifferenceReferenceMeaning':'first chronological date among maximum ties; with all-zero differences this is not a uniquely worst or erroneous day',
             'volumeSourceComparisonRecomputed':False,'capacityStudyRecomputed':False,'sourceIndependentlyAuthenticated':False,
             'feedIndependenceCertified':False,'supplierFinalityCertified':False,'revisionHistoryCertified':False,
             'historicalDailyAvailabilityCertified':False,'exchangeCalendarCertified':False,'independentEffectSamples':0,
             'causalEffectVerified':False,'strategyReturnCertified':False,'networkCalls':0,'canTrade':False,'canNotify':False}
    (FOLDER/'independent.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({key:receipt[key] for key in ('researchId','status','commonDates','fieldComparisons','exactCounts','maximumAbsoluteCnyError','maximumAbsoluteRelativePctError','volumeSourceComparisonRecomputed','sourceIndependentlyAuthenticated','networkCalls')},ensure_ascii=False,indent=2))


if __name__=='__main__':
    main()
