"""C26 and C29. Verify a stored Sina or Tencent series against the original response."""
from decimal import Decimal
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
import json,hashlib,os
from verify_pages85 import main,prepare,wait_for_scan,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(editor,base,token)['closeScan']
    route='/api/research/stock-observations'
    code='600884'
    provider=os.getenv('FAYO_LINK_PROVIDER','sina')
    assert provider in ('sina','tencent')
    endpoint=base+route+'?symbol='+code+'&provider='+provider
    auth={'Origin':base,'Authorization':'Bearer '+token}
    assert editor.request.get(base+route+'?symbol='+code+'&provider=sina',headers=auth).status==400
    assert editor.request.get(endpoint+'&view=bars&provider=tencent',headers=auth).status==400
    assert viewer.request.get(endpoint+'&view=bars',headers={**auth,'Authorization':'Bearer '+visitor}).json()['locked']
    views=[]
    requests=[]
    errors=[]
    editor.on('pageerror',lambda e:errors.append(str(e)))
    editor.on('request',lambda r:requests.append(r.method) if '/api/research/' in r.url else None)
    editor.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    for width,entry in [(1440,'/'),(390,'/m')]:
        editor.set_viewport_size(dict(width=width,height=900))
        editor.goto(base+entry,wait_until='domcontentloaded')
        if width==390:editor.locator('#menuBtn').click()
        scope=editor.locator('.desk-groups' if width==1440 else '#sideDrawer')
        menu=scope.locator('.dgroup').filter(has=editor.locator('[data-go="research"]')).first
        if menu.locator('.dgroup-head').get_attribute('aria-expanded')!='true':menu.locator('.dgroup-head').click()
        menu.locator('[data-go="research"]').first.click()
        editor.locator('[data-card-load="C26"]').click()
        card=editor.locator('#cardData-C26')
        card.locator('input[placeholder="六位证券代码"]').first.fill(code,timeout=12000)
        card.locator('select').filter(has=editor.locator('option[value="sina"]')).first.select_option(provider,timeout=6000)
        with editor.expect_response(lambda r:r.url==endpoint+('&view=bars' if provider=='sina' else ''),timeout=9000) as read:
            card.get_by_role('button',name='核对原始历史',exact=True).click()
        assert read.value.status==200,read.value.status
        r=read.value.json()['result']
        assert r['stock']['provider']==provider
        if provider=='sina':assert r['scope']=='archive-bars-only' and r['history']['archiveReadOnly']
        else:assert r['history']['archiveReadOnly'] and r['history']['status']=='stored-observation' and r['observation']['changed'] is False
        assert r['researchOnly'] and not r['canTrade'] and not r['canNotify'] and not r['productionWeightsChanged']
        obs=r['observation']
        digest=obs['observationHash']
        expect(card).to_contain_text(digest)
        expect(card).to_contain_text(str(r['stock']['bars'][-1]['volume']))
        original=root/'observations'
        filename=next(original.glob(code+'/*/'+str(obs['revision']).zfill(6)+'.json'))
        stored=json.loads(filename.read_bytes())
        assert stored['observationHash']==digest
        rawHash=stored['context']['sourceEvidence']['rawHash']
        raw=(original/'source-responses'/(rawHash+'.json')).read_bytes()
        assert hashlib.sha256(raw).hexdigest()==rawHash
        if provider=='tencent':
            # Tencent day rows are [date, open, close, high, low, lots].
            rows=[dict(day=d,open=o,close=c,high=h,low=l,volume=Decimal(v)*100)
                  for d,o,c,h,l,v,*_ in json.loads(raw)['data']['sh'+code]['day']]
        else:
            rows=json.loads(raw)['result']['data']
        assert len(rows)==len(r['stock']['bars'])==120
        for a,b in zip(rows,r['stock']['bars']):
            assert a['day']==b['date'] and all(Decimal(a[k])==Decimal(str(b[k])) for k in ('open','high','low','close','volume'))
        replies=[]
        editor.on('response',lambda r,replies=replies:replies.append(r) if route+'?' in r.url and 'observationHash=' in r.url else None)
        facts=editor.evaluate("""async code=>{
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const api=async url=>(await fetch(url,{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')}})).json();
          const check=await readCardEvidence({api,code,role:'edit',signal:new AbortController().signal,
            onlyPaths:['/api/research/strategy36','/api/research/stock-observations']});
          return check.cards.map(c=>[c.cardId,c.facts.slice(0,3)]);
        }""",code)
        print(width,str(facts)[:240],errors,flush=True)
        assert len(replies)==1 and replies[0].status==200
        query=parse_qs(urlsplit(replies[0].url).query)
        assert query['provider']==[provider] and query['observationHash']==[digest]
        label,expected={'sina':('新浪',11),'tencent':('腾讯',15)}[provider]
        assert label+'未复权日线' in str(facts) and digest in str(facts) and f'策略可判 {expected}/36' in str(facts)
        assert not errors and card.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
        views.append(dict(width=width,route=entry,code=code,provider=provider,decidable=expected,observationHash=digest,rawHash=rawHash,bars=len(rows),boundReads=len(replies)))
    assert not events.read_text() and set(requests)=={'GET'}
    return dict(day=meta['day'],snapshot=meta['snapshotId'],views=views,readOnly=True,pushCalls=0,physicalDevice=False)

if __name__=='__main__':main(verify,prepare)
