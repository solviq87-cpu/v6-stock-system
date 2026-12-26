"""FN086. Real concurrent captures in a disposable editor. Omit raw payload and credentials."""
import hashlib,json
from verify_brief58 import main,local_pair

def verify(browser,base,password,root):
    page,view,token,visitor,origin,headers=local_pair(browser,base,password)
    path='/api/research/public-context'
    payload={'symbol':'600884','date':'2026-12-21','historyDays':10}
    events=root/'wash-events'
    events.write_text('')
    denied=view.request.post(base+path,data=payload,headers=dict(origin,Authorization='Bearer '+visitor))
    assert not denied.json().get('result')
    wrong=page.request.post(base+path+'?symbol=600000',data=payload,headers=headers)
    assert wrong.status==400
    page.goto(base+'/nova/index.html',wait_until='domcontentloaded')
    replies=page.evaluate("""async({path,payload,token})=>Promise.all([1,2].map(async()=> {
       const response=await fetch(path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
       return response.json();
    }))""",dict(path=path,payload=payload,token=token))
    a,b=replies
    assert a.get('ok') and b.get('ok') and a['result']==b['result']
    assert a['archive']['hash']==b['archive']['hash']
    assert sorted(r['archive']['reused'] for r in replies)==[False,True]
    files=list((root/'data/public-market-context').glob('*.json'))
    assert len(files)==1 and hashlib.sha256(files[0].read_bytes()).hexdigest()==a['archive']['hash']
    assert not list(files[0].parent.glob('*.tmp')) and files[0].stat().st_mode&0o077==0
    r=a['result']
    assert json.loads(files[0].read_bytes())==r
    assert r['verifiedLive'] is False and r['researchOnly'] is True
    assert r['stockFlow']['symbol']==payload['symbol'] and not r['canTrade'] and not r['canNotify']
    assert not events.read_text()
    return dict(scope='FN086',request=payload,viewerDenied=True,ambiguousStatus=wrong.status,
        joined=len(replies),archives=len(files),stagedFiles=len(list(files[0].parent.glob('*.tmp'))),verifiedLive=r['verifiedLive'],hash=a['archive']['hash'],tradeDate=r['tradeDate'],retrievedAt=r['retrievedAt'],
        evidence={k:dict(method=r[k]['fundsMethod'],source=r[k]['source'],records=len(r[k]['records']),
            exact=[x['mainNetInflow'] for x in r[k]['records'] if x['tradeDate']==payload['date']]) for k in ('marketFlow','stockFlow')},
        gaps=[dict(source=e['source'],code=e['code']) for e in r['errors']],pushCalls=0)
if __name__=='__main__':
    main(verify)
