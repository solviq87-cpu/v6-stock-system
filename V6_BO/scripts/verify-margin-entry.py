"""Original source pair -> native state -> C01/02/17/38, no response stubs."""
import hashlib,json,os
from pathlib import Path
from verify_pages85 import main,prepare,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    results=[]
    for page,key,role,width,route in [(editor,token,'edit',1440,'/'),(viewer,visitor,'view',390,'/m')]:
        page.set_viewport_size(dict(width=width,height=900))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        with page.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as response:
            page.goto(base+route,wait_until='domcontentloaded')
        state=response.value.json()
        day=state['closeSession']['day']
        assert state['sessionRole']==role
        pair=Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/('pair-'+day+'.json')
        raw=pair.read_bytes()
        data=json.loads(raw)
        m=state['external']['items']['margin']
        print(day,role,m.get('date'),m.get('source'),flush=True)
        sh,=data['sse']['pageHelp']['data']
        sz,=[x for x in data['sz']['result']['data'] if x['DIM_DATE']==m['date']+' 00:00:00' and x['SCDM']=='001']
        assert sh['opDate']==m['date'].replace('-','') and m['date']<=day
        assert m['sourceQuoteAt'] is None and m['partial'] is False and m['receivedAt']==max(data['sseAt'],data['szAt'])
        assert sh['rzye']+sz['RZYE']==m['rzBalance'] and sh['rqylje']+sz['RQYE']==m['rqBalance']
        assert sh['rzrqjyzl']+sz['RZRQYE']==m['totalBalance']==m['rzBalance']+m['rqBalance']
        assert all(m[k] is False for k in ['canTrade','canNotify','canTrain','verifiedLive','decisionEligible'])
        cards={}
        for card in ('C01','C02','C38','C17'):
            if card=='C01':page.locator('#refreshCapsule').click()
            if card=='C17':page.locator('[data-go="opp"]:visible').first.click()
            box=page.locator('[data-margin-card="'+card+'"]:visible')
            expect(box).to_be_visible(timeout=8000)
            box.locator('summary').click()
            text=box.inner_text()
            assert all(str(s) in text for s in [m['date'],m['note'],m['totalBalance'],m['rzBalance'],m['rqBalance'],'源报价时间为空','非实时行情','沪深同日完整披露'])
            assert box.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
            cards[card]=text
            print(card,'matched',flush=True)
            if card=='C01':page.locator('#drawerClose').click()
        check=page.evaluate("""async role=>{
         const {readCardEvidence}=await import('/nova/card-audit.mjs');
         const {marginDisclosure}=await import('/nova/margin-disclosure.mjs');
         const api=async path=>(await fetch(path,{headers:{Authorization:'Bearer '+localStorage.getItem('qd_device')}})).json();
         const report=await readCardEvidence({api,role,code:'600884',signal:new AbortController().signal,onlyPaths:['/api/state']});
         const state=await api('/api/state'),drops=[];
         for(const kind of ['missing','zero','receipt','partial','mismatch','stale','conflict','live','note']){
          const v=structuredClone(state),m=v.external.items.margin;
          if(kind==='missing')delete m.sourceQuoteAt;
          if(kind==='zero')m.sourceQuoteAt=0;
          if(kind==='receipt')m.sourceQuoteAt=m.receivedAt;
          if(kind==='partial')m.partial=true;
          if(kind==='mismatch')m.totalBalance++;
          if(kind==='stale')m.stale=true;
          if(kind==='conflict')m.exchanges.szse.date='2001-01-01';
          if(kind==='live')m.verifiedLive=true;
          if(kind==='note')m.note+='错误';
          if(!marginDisclosure(v,report.date))drops.push(kind);
         }
         return {drops,checks:report.cards.map(c=>({id:c.cardId,fields:Object.fromEntries(c.fields.filter(f=>f.field.startsWith('external.items.margin.')).map(f=>[f.field.split('.').pop(),f.state])),shown:c.facts.some(s=>s.includes('源报价时间为空'))})).filter(x=>Object.keys(x.fields).length)};
        }""",role)
        print(check,flush=True)
        assert not errors and len(check['drops'])==9
        assert {c['id'] for c in check['checks']}==set(cards)
        for c in check['checks']:
            assert c['shown'] and c['fields']==dict.fromkeys(['note','rzBalance','rqBalance','totalBalance','date','partial'],'ok')|{'sourceQuoteAt':'ok-null'}
        results.append(dict(role=role,width=width,route=route,cards=cards,**check))
    assert not events.read_text()
    return dict(day=day,sha256=hashlib.sha256(raw).hexdigest(),sseAt=data['sseAt'],szAt=data['szAt'],
                sse=sh['rzrqjyzl'],szse=sz['RZRQYE'],views=results,notifications=0,
                margin={k:m[k] for k in ('date','source','note','receivedAt','sourceQuoteAt','partial','rzBalance','rqBalance','totalBalance')})

if __name__=='__main__':main(verify,prepare)
