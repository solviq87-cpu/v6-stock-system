"""Verify C24 against retained unadjusted bars, using the disposable native server."""
import hashlib
import json
import secrets
from playwright.sync_api import expect


def check(page,base,password,token):
    route='/api/research/workspace'
    url=base+route
    req=page.request
    headers={'Authorization':'Bearer '+token,'Origin':base}
    viewer=secrets.token_hex(18)
    assert req.post(base+'/api/lock/setup',headers=headers,
        data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
    pending=req.post(base+'/api/lock/unlock',data=dict(role='view',password=viewer,fp='FAYO_QA_RECORDS')).json()
    assert req.post(base+'/api/lock/pending-approve',headers=headers,data=dict(req=pending['req'],allow=True)).json()['ok']
    visitor=req.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token']
    def review(symbol):
        return dict(action='review',symbol=symbol,provider='tencent',requestId='read_archive_'+symbol)
    def post(data):
        return req.post(url,headers=headers,data=data)
    def read(params):
        raw=req.get(url,params=params,headers=headers)
        assert raw.status==200 and raw.json()['ok'] and 'no-store' in raw.headers['cache-control'],raw.status
        return raw.json()['result']
    for auth in ({'Origin':base},{'Origin':base,'Authorization':'Bearer '+visitor}):
        for method,query in [('GET','?view=archive&symbol=600519'),('POST',''),('GET','?export=1')]:
            r=req.fetch(url+query,headers=auth,method=method,data=review('600519') if method=='POST' else None)
            assert 'result' not in r.json() and (r.status==403 or r.json().get('locked'))
    assert req.get(url+'?view=archive&symbol=600519&symbol=002077',headers=headers).status==422
    assert req.get(url+'?view=archive&export=1&symbol=600519',headers=headers).status==422
    empty=req.get(url+'?view=archive&symbol=600519',headers=headers)
    assert empty.status==200 and empty.json()['ok']
    blank=empty.json()['result']
    assert blank['symbol']=='600519' and blank['status']=='empty' and blank['total']==0
    assert not {'runId','lastBar','tradeDate','observationHash'}.intersection(blank)
    runs={}
    for symbol in ['600519','002077']:
        body=review(symbol)
        saved=post(body).json()
        assert saved.get('ok') and saved['reused'] is False,saved.get('error')
        runs[symbol]=saved['runId']
    retry=post(review('600519')).json()
    assert retry['ok'] and retry['reused'] and retry['runId']==runs['600519']
    conflict=post(dict(review('600519'),symbol='002077'))
    assert not conflict.json()['ok']
    first=read({'limit':1})
    cutoff=first['asOf']
    second=read({'asOf':cutoff,'limit':1,'offset':1})
    assert first['runs']['total']==second['runs']['total']==2
    ordered=[x['runs']['rows'][0]['id'] for x in (first,second)]
    assert ordered==list(runs.values())[::-1]
    older=second['runs']['rows'][0]
    prior=read(dict(asOf=older['recordedAt']))
    assert prior['runs']['total']==1 and prior['selectedRun']['id']==older['id']
    hidden=req.get(url,headers=headers,params=dict(asOf=older['recordedAt'],runId=ordered[0]))
    assert not hidden.json()['ok'] and 'result' not in hidden.json()
    page.set_default_timeout(25000)
    page.set_viewport_size(dict(width=390,height=960))
    page.goto(base+'/nova/index.html#/lab/records')
    main=page.locator('.fy-main')
    choices=main.locator('.fy-record-choice')
    expect(choices).to_have_count(2)
    card=page.evaluate("""async path=>{
      const {createClient}=await import('/nova/client.js');
      const {readCardEvidence}=await import('/nova/card-audit.mjs');
      const {api}=createClient();
      let receipt;
      const {cards}=await readCardEvidence({api:async(u,o)=>{
        const v=await api(u,o);if(u.startsWith(path+'?'))receipt=v.result;return v;
      },code:'002077',role:'edit',onlyPaths:[path],signal:new AbortController().signal});
      const c=cards.find(x=>x.cardId==='C24');
      return {receipt,facts:c.facts,reason:c.routes.find(r=>r.path===path).reason};
    }""",route)
    assert card['reason']=='已读取' and card['receipt']['runId']==ordered[0],card['reason']
    assert any(ordered[0][:12] in fact for fact in card['facts'])
    with page.expect_response(lambda r:r.url.startswith(url+'?') and older['id'] in r.url) as replay:
        choices.last.click()
    before=replay.value.json()['result']
    run=before['selectedRun']
    assert run['id']==older['id'] and run['symbol']=='600519'
    expect(choices.last).to_have_attribute('aria-pressed','true')
    page.set_viewport_size(dict(width=1440,height=960))
    with page.expect_download() as dl:
        main.get_by_role('button',name='导出当前证据',exact=True).click()
    raw=dl.value.path().read_bytes()
    export=json.loads(raw)
    assert export['mode']=='research-reproducible-export' and export['asOf']==before['asOf']
    assert export['canNotify'] is export['canTrade'] is export['productionWeightsChanged'] is False
    assert export['run']==run and export['timeline']==before['timeline']
    assert run['priceBasis']=='unadjusted' and run['bars'][-1]['date']==run['tradeDate']
    assert len(run['bars'])>=60 and run['tradeDate']==card['receipt']['tradeDate']
    return dict(day=run['tradeDate'],routes={route:card['reason']},fields=[],card=card,ordered=ordered,
        cutoff=cutoff,priorAt=older['recordedAt'],priorCount=1,empty=blank,denied=['anonymous','viewer','duplicate','mixed-export','future','conflict'],
        reused=retry['runId'],export=dict(runId=run['id'],symbol=run['symbol'],asOf=export['asOf'],sha256=hashlib.sha256(raw).hexdigest(),
        observationHash=run['observationHash'],bars=len(run['bars']),lastClose=run['bars'][-1]['close'],canTrade=export['canTrade']))
