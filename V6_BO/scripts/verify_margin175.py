"""FD142–148. Verify dated balances against both raw disclosures, with no inferred clock."""
import hashlib,json,os
from pathlib import Path
from verify_pages85 import main,prepare,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    day='2026-12-18'
    path=Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/('pair-'+day+'.exact.json')
    raw=path.read_bytes()
    saved=json.loads(raw)
    sh,=saved['sse']['pageHelp']['data']
    sz,=[x for x in saved['sz']['result']['data'] if x['DIM_DATE']==day+' 00:00:00' and x['SCDM']=='001']
    assert sh['opDate']==day.replace('-','') and sz['XOB_MARKET_0001']=='融资融券_深证'
    assert sh['rzye']+sh['rqylje']==sh['rzrqjyzl'] and sz['RZYE']+sz['RQYE']==sz['RZRQYE']
    amounts=dict(rzBalance=sh['rzye']+sz['RZYE'],rqBalance=sh['rqylje']+sz['RQYE'],
                 totalBalance=sh['rzrqjyzl']+sz['RZRQYE'])
    events=root/'wash-events'
    events.write_text('')
    roles=[]
    for p,role,key,w in [(editor,'edit',token,1440),(viewer,'view',visitor,390)]:
        p.set_viewport_size(dict(width=w,height=900))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        state=p.request.get(base+'/api/state',headers={'Authorization':'Bearer '+key}).json()
        m=state['external']['items']['margin']
        print(role,state['closeSession']['day'],m.get('source'),m.get('date'),flush=True)
        assert m['date']==day and m['source']=='sse+eastmoney-szse' and m['sourceQuoteAt'] is None
        assert m['unit']=='CNY' and all(m[k]==n for k,n in amounts.items())
        assert not any(m[k] for k in ['canTrade','canNotify','canTrain','verifiedLive','decisionEligible','partial'])
        assert m['receivedAt']==max(saved['szAt'],saved['sseAt'])
        assert m['exchanges']['szse']['totalBalance']==sz['RZRQYE']
        assert m['exchanges']['sse']['totalBalance']==sh['rzrqjyzl']
        p.goto(base+'/nova/index.html#/pulse/market-overview',wait_until='domcontentloaded')
        node=p.locator('[data-margin-day="'+day+'"]').first
        expect(node).to_be_visible(timeout=30000)
        label=node.inner_text()
        for text in [day,'不含北交所','上交所','东财转报','非实时行情']+[f'{n/1e8:.2f}' for n in [amounts['totalBalance'],sz['RZRQYE'],sh['rzrqjyzl']]]:
            assert text in label,label
        assert '滞后披露' not in label
        roles.append(dict(role=role,width=w,label=label))
    assert not events.read_text()
    return dict(day=day,sourceQuoteAt=None,amounts=amounts,roles=roles,sha256=hashlib.sha256(raw).hexdigest(),
                sseAt=saved['sseAt'],szAt=saved['szAt'],sse=sh['rzrqjyzl'],szse=sz['RZRQYE'],live=False,notifications=0)

if __name__=='__main__':main(verify,prepare)
