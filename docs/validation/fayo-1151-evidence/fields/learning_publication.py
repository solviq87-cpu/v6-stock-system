"""#168 FN099 STR08. Original GET and read-only POST on two disposable
devices with no egress. Never force or seed an actual learning task.
"""
from pair import *
from datetime import datetime

def ms(day, hhmm):
    return int(datetime.fromisoformat(day+'T'+hhmm+':00+08:00').timestamp()*1000)

origin='2026-11-09'
nextday='2026-11-10'
rows=[]
def sample(same,when=None,kind=None):
    day=origin if same else nextday
    label=dict(date=day.replace('-',''),hit=False,limitUp=False,nextPct=0,maxGain=1,
               integrity=dict(version='calendar-final-ohlcv-v1',targetDate=day))
    if not same:
        label.update(closeGain=0,openGap=0)
    row=dict(code=str(600000+len(rows)),date='20261109',ts=when or ms(origin,'09:25'),
             price=10,prob=70,type=kind or ('auczt' if same else 'trend'))
    row['resolved' if same else 'nd']=label
    rows.append(row)
    return row,label

def layer(obj,path):
    for key in path.split('.') if path else []:
        obj=obj.setdefault(key,{})
    return obj

layers=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality']
for same in (True,False):
    for path in layers:
        s,label=sample(same)
        layer(s,path)['firstKnownAt']=s['ts']
        # A late outcome receipt is allowed. Do not backfill the signal.
        layer(label,path)['knownAt']=ms('2026-11-11','16:00')
    for q in ('strong','ok','fake','miss'):
        sample(same)[1]['quality']=q
sample(False,ms(origin,'15:40'),'yier')
expected=len(rows)
for same in (True,False):
    closed=ms(origin if same else nextday,'15:31')
    sample(same,closed)
    for path in layers:
        for key in ('firstKnownAt','publishedAt','firstObservedAt'):
            row,_=sample(same)
            layer(row,path)[key]=closed
        for scope in ('signal','result','integrity'):
            row,label=sample(same)
            part=layer(dict(signal=row,result=label,integrity=label['integrity'])[scope],path)
            part['revoked']=True

def probe(p,method='GET',retired=None):
    token=retired or p.evaluate("localStorage.getItem('qd_device')")
    r=p.request.fetch(base+'/api/learn-status',method=method,
        headers={'Origin':base,'Authorization':'Bearer '+token},data={} if method=='POST' else None,max_redirects=0)
    if retired:
        assert r.status in (401,403) and 'status' not in r.json()
        return
    assert r.status==200 and 'no-store' in r.headers['cache-control']
    d=r.json()
    assert d['ok'] and d['total']==len(rows) and d['status']['counts']['matured']==d['resolved']
    assert all(k not in d for k in ('signals','ran','seeded'))
    return d['resolved']

with pair() as (desktop,phone,home,restart,retired):
    for page in (desktop,phone):page.goto(base+'/manifest.json')
    file=home/'stats.json'
    pending=home/'stats.local-receipts'
    pending.write_text(json.dumps(dict(schema=3,signals=rows,buckets={},samples=0,hits=0)))
    pending.chmod(0o600)
    pending.replace(file)
    restart()
    probe(desktop,retired=retired)
    a=probe(desktop)
    b=probe(phone,'POST')
    restart()
    c=probe(phone)
    assert json.loads(file.read_text())['signals']==rows
    print(json.dumps(dict(controlled=True,total=len(rows),expected=expected,desktop=a,mobile=b,reopened=c,rowsKept=True)))
    assert a==b==c==expected
