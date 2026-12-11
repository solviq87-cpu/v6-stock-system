"""Validate the existing offline publication; not an API or source authenticator."""
import copy
import hashlib
import json
import math
from pathlib import Path
from datetime import date,datetime,timedelta,timezone

FOLDER=Path(__file__).resolve().parent
VERSION='qs-research-result-contract-v1'
METHODS=('parkinson','garmanKlass','rogersSatchell','yangZhang','closeToClose')
STATES={'observed','zero','missing','insufficient-samples','immature','not-run','failed','not-applicable'}
def fail(reason):
    raise ValueError('研究成果拒绝发布：'+reason)
def number(value):
    return type(value) in (int,float) and math.isfinite(value)
def load_json(raw):
    return json.loads(raw,parse_constant=lambda value:fail('JSON含非有限数值：'+value))
def same_json(a,b):
    if type(a) is not type(b):return False
    if isinstance(a,dict):return a.keys()==b.keys() and all(same_json(a[k],b[k]) for k in a)
    if isinstance(a,list):return len(a)==len(b) and all(same_json(x,y) for x,y in zip(a,b))
    return a==b
def build_contract(data):
    specs=json.loads((FOLDER/'result-contract-fields.json').read_text())
    fields=[]
    for spec in specs:
        if 'literal' in spec:
            value=copy.deepcopy(spec['literal'])
        else:
            value=data
            for key in spec['path'].split('.'):
                value=value[key]
        state=spec.get('state', 'zero' if number(value) and value==0 else 'observed')
        fields.append(dict(id=spec['id'],label=spec['label'],state=state,value=copy.deepcopy(value),unit=spec.get('unit'),reason=spec.get('reason'),provenanceRef='original-archive-and-program'))
    return dict(version=VERSION,researchId=data['researchId'],provenance=dict(
        sourceRunId=data['source']['runId'],archiveSha256=data['source']['archiveSha256'],knownAt=data['source']['receivedAt'],
        asOf=data['clocks']['originalResearchCutoff'],methodVersion=data['method']['formulaVersion'],implementationSha256=data['method']['implementationSha256']),fields=fields)

def validate_result(data):
    try:
        if data['researchId']!='QS-REAL-OHLC-01' or data['researchOnly'] is not True or any(data[k] is not False for k in ('canTrade','canNotify','autoPromotion')):
            fail('研究用途或权限声明不符')
        source,coverage,sample=data['source'],data['coverage'],data['sample']
        reference=load_json((FOLDER/'result-contract-reference.json').read_bytes())
        if not same_json(source,reference['source']) or not same_json(data['method'],reference['method']):
            fail('不匹配已封存原来源或方法身份；新版本须单独研究记录，不能改写旧结果')
        if not same_json({k:v for k,v in sample.items() if k!='periodsPerYear'}, {k:v for k,v in reference['sample'].items() if k!='periodsPerYear'}):
            fail('样本日期、范围或认证声明不属于原档案')
        if data['clocks']['historicalSignalTimeCertified'] is not False or data['clocks']['retrospective'] is not True or not same_json(data['consumer'],reference['consumer']):
            fail('不能把事后观察提升为当时认证、正式部署或持续运行')
        if not same_json(data['explanation'],reference['explanation']) or data['purpose']!=reference['purpose'] or coverage['scope']!=reference['scope']:
            fail('本固定实验的程序说明发生变化，不能仅凭算术回执认证新结论')
        if not same_json(data['checks'],reference['checks']) or not same_json(data['comparisons'],reference['comparisons']):
            fail('原无网络/归档核验/效果未认证声明不一致')
        if source['provider']!='tencent' or source['symbol']!='600000' or source['archiveSha256']!='2ce5cfad9814314fd90645e54a722dc262308bfabff2c734720a6702b1e40d67' or data['method']['priceBasis']!='unadjusted':
            fail('不属于本例绑定的原始来源与价格口径')
        if source['runId']!='67bcb3e42d79e372e96e42b6cd6b143f9bc868e74d06de529baff2e65757a3ed' or source['receivedAt']!=1796043950980 or data['clocks']['originalResearchCutoff']!=1796043998199:
            fail('原事件身份或实际取得/研究截点被改写')
        if source['status']!='observed-unverified' or source['supplierFinalityConfirmed'] is not False or source['sourceTimestamp'] is not None:
            fail('不能将未认证原来源提升为已认证')
        if type(source['receivedAt']) is not int or type(data['clocks']['originalResearchCutoff']) is not int or source['receivedAt']>data['clocks']['originalResearchCutoff']:
            fail('取得时点晚于研究截点')
        for key in ('providedBars','admittedBars','excludedBars','returnObservations','independentMatureEffectSamples'):
            if type(coverage[key]) is not int or coverage[key]<0:
                fail('无效样本数')
        if coverage['providedBars']!=120 or coverage['providedBars']!=coverage['admittedBars']+coverage['excludedBars'] or coverage['returnObservations']!=coverage['admittedBars']-1 or sample['returnObservations']!=coverage['returnObservations']:
            fail('样本分母或前收参考不一致')
        if coverage['independentMatureEffectSamples']!=0 or coverage['missingExchangeSessions'] is not None or coverage['calendarCoverageCertified'] is not False:
            fail('缺失或独立效果状态被提升')
        cutoff=datetime.fromtimestamp(data['clocks']['originalResearchCutoff']/1000,timezone(timedelta(hours=8))).date()
        if not date.fromisoformat(sample['referenceDate'])<date.fromisoformat(sample['from'])<=date.fromisoformat(sample['to'])<=cutoff or date.fromisoformat(data['clocks']['calculatedOn'])<cutoff:
            fail('窗口或事后计算日期不一致')
        annual=sample['periodsPerYear']
        if type(annual) is not int or not 1<=annual<=366 or set(data['estimates'])!=set(METHODS):
            fail('估计方法或年化口径无效')
        for row in data['estimates'].values():
            v,a=row['dailyVariance'],row['annualizedVolatilityPct']
            if not number(v) or v<0 or not number(a) or a<0 or not math.isclose(a,math.sqrt(v*annual)*100,rel_tol=1e-12,abs_tol=1e-12):
                fail('年化波动与原方差/日数不一致')
        for key,row in data['estimates'].items():
            if not same_json({k:row.get(k) for k in ('id','formula','assumptions')},reference['estimatorMetadata'][key]):
                fail('缺少渲染所需的原方法说明')
        drawdown=data['pathRisk']['maxDrawdownPct']
        if not number(drawdown) or not 0<=drawdown<=100:
            fail('无效的价格路径回撤')
        contract=data['resultContract']
        if not same_json(contract,build_contract(data)) or len(contract['fields'])!=30 or len({f['id'] for f in contract['fields']})!=30:
            fail('30字段合同与原结果不一致')
        for field in contract['fields']:
            if field['state'] not in STATES or field['state'] in {'missing','not-run','not-applicable'} and (field['value'] is not None or not field['reason']):
                fail('缺失、不适用或未运行状态无原因')
        return contract
    except (KeyError,TypeError,OverflowError) as error:
        raise ValueError('研究成果拒绝发布：结构不完整') from error

def validate_publication(data,raw_bytes,receipt):
    contract=validate_result(data)
    if receipt.get('status')!='arithmetic-reproduced-on-supplied-archive' or receipt.get('resultSha256')!=hashlib.sha256(raw_bytes).hexdigest() or receipt.get('resultBytes')!=len(raw_bytes):
        fail('缺少与本次完整结果正文绑定的独立算术回执')
    if receipt.get('inputSha256')!=data['source']['archiveSha256'] or receipt.get('returnObservations')!=data['coverage']['returnObservations']:
        fail('独立算术回执的源或样本身份不符')
    if receipt.get('sourceIndependentlyAuthenticated') is not False or receipt.get('causalEffectVerified') is not False:
        fail('算术回执不能认证供应商或因果')
    if type(receipt.get('networkCalls')) is not int or receipt['networkCalls']!=0:
        fail('回执不属于本离线复核')
    deltas=receipt.get('varianceAbsoluteDeltas',{})
    if set(deltas)!=set(METHODS) or any(not number(v) or not 0<=v<1e-12 for v in deltas.values()) or not number(receipt.get('drawdownAbsoluteDeltaPct')) or not 0<=receipt['drawdownAbsoluteDeltaPct']<1e-10:
        fail('独立算术复核未通过')
    return contract
