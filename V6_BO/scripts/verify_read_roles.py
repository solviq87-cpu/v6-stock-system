"""Exercise the original read contracts against a disposable locked V6 server."""
import secrets
from urllib.parse import urlencode

# ID, role and URL are checked against the frozen ledger before credit.
CONTRACTS = {
    'RT002': ('V','auction-log'), 'RT010': ('M','decision-center'),
    'RT012': ('E','decision-center/pick-review'), 'RT013': ('V','decision-sector-context'),
    'RT015': ('M','fast-stock-moves'), 'RT021': ('E','investment-assistant/history'),
    'RT022': ('V','kline'), 'RT026': ('E','learnall-status'), 'RT047': ('E','preseal'),
    'RT048': ('E','push-log'), 'RT050': ('V','reference-indexes'),
    'RT057': ('E','research/adaptive-latest'), 'RT059': ('E','research/agent-status'),
    'RT060': ('E','research/automatic-evidence'), 'RT063': ('E','research/capabilities'),
    'RT067': ('E','research/deep/capital-policy'), 'RT076': ('E','research/news-evidence'),
    'RT084': ('E','research/stock-memory'), 'RT086': ('E','research/stock-observations'),
    'RT090': ('V','review-detail'), 'RT096': ('E','signals/evidence'),
    'RT101': ('V','strategy/dashboard'), 'RT104': ('V','v6/matches')
}


def check(page,base,password,token,quotes):
    request=page.request
    def auth(bearer):
        return {'Origin':base,**({'Authorization':'Bearer '+bearer} if bearer else {})}
    edit=auth(token)
    viewer=secrets.token_hex(18)
    assert request.post(base+'/api/lock/setup',headers=edit,
        data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
    pending=request.post(base+'/api/lock/unlock',data=dict(role='view',password=viewer,fp='FAYO_QA_ROLES')).json()
    assert request.post(base+'/api/lock/pending-approve',headers=edit,data=dict(req=pending['req'],allow=True)).json()['ok']
    view=auth(request.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token'])
    day=quotes[0]['tradeDate']
    code='600519'
    params={'RT012':dict(day=day,view='central'),'RT013':dict(date=day),
            'RT022':dict(code=code,period='day',n=30),'RT047':dict(archiveOnly=1),
            'RT060':dict(symbol=code,view='measurements',date=day),'RT076':dict(symbol=code),
            'RT084':dict(symbol=code),'RT086':dict(symbol=code,provider='tencent',view='bars'),
            'RT090':dict(code=code,date=day),'RT096':dict(code=code,date=day)}
    out={}
    for key,(role,path) in CONTRACTS.items():
        url=base+'/api/'+path
        target=url+('?'+urlencode(params[key]) if key in params else '')
        def get(headers):
            r=request.get(target,headers=headers,timeout=30000)
            return r.status,r.json()
        a,anon=get(auth(None))
        assert anon.get('locked') and not {'result','items','rows'}.intersection(anon),key
        wrong=request.post(target,headers=edit,data={})
        assert wrong.status==405 and wrong.json()['ok'] is False,key
        v,limited=get(view)
        e,full=get(edit)
        denied={'locked','readOnly','ok','error','note','msg','reason','needPassword','code','needAuth'}
        assert set(anon)<=denied,key
        if role=='E':
            assert (v==403 or limited.get('locked') is True) and set(limited)<=denied,key
        else:
            assert v==200 and not limited.get('locked'),key
        assert wrong.headers.get('allow')=='GET' and e==200 and not full.get('locked'),key
        if key=='RT010':
            # A viewer may read the common page, never the editor's drilldown.
            assert request.get(url+'?scanCode='+code,headers=view).json()['locked']
        if key=='RT015':
            assert 'providerLimits' not in limited and 'providerLimits' in full
        bad=request.get(url+'?day='+day+'&day=2000-01-01',headers=edit)
        assert bad.status==400 and bad.json()['ok'] is False and set(bad.json())<=denied,key
        retry=request.get(target,headers=edit)
        again=retry.json()
        assert retry.status==200 and 'no-store' in retry.headers.get('cache-control',''),key
        assert set(full)==set(again) and again.get('ok')==full.get('ok'),key
        rows=[full,again]+([limited] if role!='E' else [])
        for data in rows:
            assert not data.get('locked') and (data.get('ok') is not False or key in ('RT101','RT104')),key
            check_shape(key,data,day,code)
        out[key]=dict(role=role,path='/api/'+path,anonymous='locked',viewer='denied' if role=='E' else 'public',
            unsupported=wrong.status,duplicate=bad.status,recovered=retry.status,fields=sorted(full),noStore=True)
        print(key,flush=True)
    return dict(day=day,checks=out)


def check_shape(key,d,day,code):
    result=d.get('result') or {}
    if key=='RT002': assert d['count']==len(d['items'])
    elif key=='RT010': assert isinstance(d['cards'],list) and d['generatedAt']
    elif key=='RT012': assert result['day']==day and isinstance(result['rows'],list)
    elif key=='RT013': assert d['day']==day and d['canTrade'] is False
    elif key=='RT015': assert d['schemaVersion']==1 and d['servedAt']>0
    elif key=='RT021': assert d['readOnly'] and d['canTrade'] is False
    elif key=='RT022': assert d['code']==code and d['rows'] and d['rows'][-1]['date']==day
    elif key=='RT026': assert d['n']>=0 and d['hits']<=d['n']
    elif key=='RT047': assert isinstance(d['items'],list) and d['marketFrozen'] and (d['snapshotRetained'] or d['freezeUnavailable'])
    elif key=='RT048': assert d['shown']==len(d['log'])<=d['count']
    elif key=='RT050': assert len(d['items'])==4 and d['canTrade'] is False and d['closeDay']==day
    elif key=='RT057': assert d['status']=='unconfigured' and d['canTrade'] is d['verifiedLive'] is False
    elif key=='RT059': assert d['catalog'] and d['agent']
    elif key=='RT060': assert result['symbol']==code and result['through']==day and result['barCount']>0
    elif key=='RT063': assert d['capabilities'] and d['verifiedLive'] is False
    elif key=='RT067': assert result['mode'] and result['asOf'] and result['monthly']
    elif key=='RT076': assert isinstance(result['rows'],list) and result['total']>=len(result['rows'])
    elif key=='RT084': assert result['symbol']==code and result['canTrade'] is False
    elif key=='RT086': assert result['stock']['symbol']==code and result['stock']['bars'][-1]['date']==day
    elif key=='RT090': assert d['code']==code and d['date'].replace('-','')==day.replace('-','')
    elif key=='RT096': assert d['canTrade'] is False and d['total']>=len(d['records'])
    elif key in ('RT101','RT104'):
        assert d['ok'] is False and d['closeReview']['kind']=='local-close-review' and d['closeReview']['day']==day
        assert d.get('status')=='not-ready' if key=='RT104' else d['code']=='MARKET_INPUTS_INCOMPLETE'
    else: raise AssertionError(key)
