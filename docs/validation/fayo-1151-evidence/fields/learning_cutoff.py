"""FN099 / STR08. Local negative controls, not authentic forward observations.
Run in unshared loopback with Node 22 on PATH. Only aggregate counts leave the
temporary location. No learning jobs, deliveries or supplier calls are started.
"""
from pair import *
from datetime import datetime

point=lambda t:int(datetime.fromisoformat(t+'+08:00').timestamp()*1000)
asof=point('2026-11-11T16:00:00')
future=point('2097-01-01T15:20:00')
flags=[
  ('complete',False),('closed',False),('partial',True),('suspended',True),('halt',True),
  ('tradeDate','2026-11-05'),('symbol','000001'),('withdrawn',True),
  *[(k,future) for k in ('knownAt','receivedAt','recordedAt','firstKnownAt',
      'retrievedAt','revisedAt','observedAt','availableAt','quoteAt')]
]
series=[]
for same in (True,False):
    cases=[('valid',None,None)]
    cases.extend((layer,key,value) for layer in ('result','integrity') for key,value in flags)
    cases.extend([('signal',key,future) for key in ('firstKnownAt','knownAt','receivedAt')])
    for layer,key,value in cases:
        day='20261109' if same else '20261110'
        integrity=dict(version='calendar-final-ohlcv-v1',targetDate='2026-11-09' if same else '2026-11-10')
        result=dict(date=day,hit=False,limitUp=False,nextPct=0,maxGain=1,integrity=integrity)
        if not same:result.update(closeGain=0,openGap=0)
        signal=dict(code=str(600000+len(series)),date='20261109',ts=point('2026-11-09T09:25:00'),
              price=10,prob=70,type='auczt' if same else 'trend')
        signal['resolved' if same else 'nd']=result
        if key:
            {'signal':signal,'result':result,'integrity':integrity}[layer][key]=value
        series.append(dict(same=same,signal=signal,case=layer+'/'+str(key)))
validCount=sum(item['case']=='valid/None' for item in series)
assert validCount==2

raw="""
const I=require('./src/core/learning-outcome-integrity');
const {flags,series,asof}=JSON.parse(require('fs').readFileSync(0,'utf8'));
const invalid=[];
for(const {same,signal,case:id} of series){
 const valid=same?I.validSameDay(signal,asof):I.validNext(signal,asof);
 if(id==='valid/None'){if(!valid)throw Error('original controls not accepted');}
 else if(valid)invalid.push([same?'auction':'next',id]);
}
const bars=[];
for(const same of [false,true]){
 const signal=series.find(x=>x.same===same&&x.case==='valid/None').signal;
 for(const [key,value] of [[null,null],...flags]){
  const bar=date=>({date,open:10,high:10.1,low:9.9,close:10,volume:100,pct:0});
  const feed={src:'history',adjust:'unadjusted',receivedAt:asof,
    rows:[bar('2026-11-09'),bar('2026-11-10')]};
  if(key)feed.rows[same?0:1][key]=value;
  const usable=same?I.usableSameDayBar(signal,feed,asof):I.usableBars(signal,feed,asof);
  if(!key&&!usable)throw Error('original bars not accepted');
  if(key&&usable)bars.push([same?'auction':'next',key]);
 }
}
console.log(JSON.stringify({invalid,bars}));
"""
tested=json.loads(subprocess.run(['node','-e',raw],cwd=ROOT,
    input=json.dumps(dict(flags=flags,series=series,asof=asof)),text=True,capture_output=True,
    check=True).stdout)
print('affected labels',len(tested['invalid']),'affected input bars',len(tested['bars']),flush=True)
print(json.dumps(tested),flush=True)


def check(page,post=False,token=None):
    t=token or page.evaluate("localStorage.getItem('qd_device')")
    r=page.request.fetch(base+'/api/learn-status',headers={
        'Origin':base,'Authorization':'Bearer '+t},method='POST' if post else 'GET',
        data={} if post else None,max_redirects=0)
    if token:
        assert r.status in (401,403)
        return
    data=r.json()
    assert r.status==200 and data['ok'] is True and data['total']==len(series)
    assert data['status']['counts']['matured']==data['resolved']
    return data['resolved']


with pair() as (pc,phone,w,restart,retired):
    for page in (pc,phone):page.goto(base+'/manifest.json')
    file=w/'stats.json'
    content=json.dumps(dict(schema=3,signals=[it['signal'] for it in series],
                            buckets={},samples=0,hits=0)).encode()
    fresh=w/'stats.local-controls'
    fresh.write_bytes(content)
    fresh.chmod(0o600)
    fresh.replace(file)
    restart()
    check(pc,False,retired)
    first=check(pc)
    second=check(phone,True)
    restart()
    again=check(phone)
    restored=json.loads(file.read_bytes())
    print('HTTP controls',len(series),'expected',validCount,'actual',first,second,again,flush=True)
    assert restored['signals']==json.loads(content)['signals']
    assert validCount==first==second==again
assert not tested['invalid'] and not tested['bars']
