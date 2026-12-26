"""STR01 / C06. Independent December main-board sample, not a second strategy runner."""
from decimal import Decimal as D
from pathlib import Path
import hashlib,json,os
from verify_pages85 import main,prepare,local_pair,wait_for_scan

def verify(browser,base,password,root):
    assert __debug__
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(editor,base,token)['closeScan']
    day=scan['day']
    baseline=json.loads((Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-close-extended.json').read_text())
    assert scan['snapshotId']==baseline['snapshot'] and scan['counts']==baseline['counts']
    raw=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')).read_bytes()
    assert hashlib.sha256(raw).hexdigest()==baseline['rawHash']
    quotes={q['code']:q for q in json.loads(raw,parse_float=D)['snapshot']['stocks']}
    results={}
    excluded=[]
    for code,digest in baseline['historyFiles'].items():
        data=(Path(os.environ['V6_CLOSE_HISTORY_DIR'])/(code+'.json')).read_bytes()
        assert hashlib.sha256(data).hexdigest()==digest
        k=json.loads(data,parse_float=D)
        q=quotes[code]
        assert code.startswith(('00','60')) and not any(s in q['name'] for s in ('ST','退'))
        assert k['code']==code and k['src']=='tx' and k['adjust']=='qfq' and q['quoteSource']=='tencent'
        if 0<q['floatCap']<4000000000:
            excluded.append(code)
            continue
        assert q['floatCap']>=4000000000
        bars=k['rows']
        assert len(bars)>=91 and bars[-1]['date']==day
        assert all(r['turnover'] is None and r['amountMethod']=='close-times-volume-estimate' for r in bars)
        assert all(q[f]==bars[-1][f] for f in ('volume','open','high','low')) and q['price']==bars[-1]['close']
        assert q['volumeUnit']=='lots' and all(r['pct'] is not None for r in bars[-90:])
        pct=q['pct']
        ma={n:sum(D(r['close']) for r in bars[-n:])/n for n in (5,10,20,60)}
        vols=[r['volume'] for r in bars]
        prior=[v for v in vols[-6:-1] if v>0]
        assert prior
        # No two-day rank, chip turnover, comparable five-day turnover or sector evidence.
        one=0<pct<=7 and all(b['pct']>0 for b in bars[-3:]) and sum(b['pct']>=D('9.7') for b in bars[-90:])>=2
        two=pct>0 and vols[-1]<vols[-2] and q['price']>=ma[5]*D('.995')
        five=q['floatCap']<50000000000 and q['turnover']>3 and q['price']>D('2.5') and q['price']>=ma[60]*D('.995') and sum(vols[-3:])>sum(vols[-6:-3])
        six=ma[5]>ma[10]>ma[20] and q['price']>=max(b['high'] for b in bars[-21:-1]) and vols[-1]*len(prior)>sum(prior)*D('1.3')
        results[code]=[None if one else False,two,None,None,None if five else False,six]
    assert len(results)==scan['counts']['evaluated'] and scan['counts']['marketTurnoverInputs']==0
    tally=[dict(id=i+1,hits=sum(r[i] is True for r in results.values()),unknown=sum(r[i] is None for r in results.values()),
                misses=sum(r[i] is False for r in results.values())) for i in range(6)]
    assert tally==scan['ruleCoverage'],tally
    matches=sorted(c for c,r in results.items() if any(r))
    for view in baseline['views']:
        if view['kind']=='matches':
            assert sorted(x['code'] for x in view['rows'])==matches
        for x in view['rows']:
            rule=results[x['code']]
            assert x['hit']==[i+1 for i,s in enumerate(rule) if s is True]
            assert x['unknown']==[i+1 for i,s in enumerate(rule) if s is None]
    code='002045'
    assert code in matches and scan['chartable']==0
    denials=[]
    for role,auth in [('edit',headers),('view',dict(origin,Authorization='Bearer '+visitor))]:
        for name,query in [('kline-marks',dict(code=code,date=day,day=day)),('research/strategy36',dict(symbol=code,date=day))]:
            page=editor if role=='edit' else viewer
            r=page.request.get(base+'/api/'+name,params=dict(query,snapshot=scan['snapshotId']),headers=auth)
            body=r.json()
            assert body.get('ok') is False and not {'result','focusBar','closeMeasures','paper','flow','currentQuote'}.intersection(body)
            if name=='research/strategy36' and role=='view':
                assert body.get('locked') is True
            elif name=='kline-marks':
                assert '实报日线' in body['error']
            else:
                assert r.status==422 and '日线' in body['error']
            denials.append(dict(role=role,route=name,status=r.status,locked=body.get('locked') is True))
    assert not events.read_text()
    return dict(day=day,snapshot=scan['snapshotId'],rawHash=baseline['rawHash'],excluded=excluded,
        rules=tally,decisions=results,matches=matches,readDenials=denials,estimatedAmountCode=code,
        historicalOnly=True,completeForScope=scan['completeForScope'],pushCalls=0)

if __name__=='__main__':main(verify,prepare)
