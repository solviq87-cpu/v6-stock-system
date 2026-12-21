"""Quant pool with original same-day receipts and separately dated close histories."""
from verify_brief58 import main,local_pair,expect
from pathlib import Path
import json,time,shutil,sys,hashlib,subprocess,os
from unittest.mock import patch
def prepare(original):
    def launch(root,*args,**kwargs):
        files=Path(sys.argv[2])
        for name in ('stocks_snapshot.json','ztPool_snapshot.json'):
            shutil.copyfile(files/name,root/name)
        for name in ('.kline_cache','data/exchange-roster'):
            shutil.copytree(files/name,root/name)
        real=subprocess.Popen
        def configure(*a,**kw):
            kw['env']['V6_CLOSE_HISTORY_DIR']=os.pathsep.join(sys.argv[3:])
            return real(*a,**kw)
        with patch.object(subprocess,'Popen',configure):return original(root,*args,**kwargs)
    return launch

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    stock=json.loads((root/'stocks_snapshot.json').read_bytes())
    batch={r['code']:r for r in stock['rows']}
    events=root/'wash-events'
    events.write_text('')
    rows=[]
    mobile=browser.new_page(service_workers='block',viewport={'width':390,'height':900},is_mobile=True,has_touch=True)
    for page,role,token in [(edit,'edit',key),(mobile,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        for method in (['GET','POST'] if role=='edit' else ['GET']):
            started=time.monotonic()
            btn=page.get_by_role('button',name='盘中重算本池',exact=True)
            with page.expect_response(lambda r:'/api/quant-picks?' in r.url and r.request.method==method,timeout=60000) as q:
                if method=='GET':page.goto(base+'/nova/index.html#/opportunities/quant')
                else:btn.click()
            data=q.value.json()
            elapsed=round((time.monotonic()-started)*1000)
            print(len(data.get('items',[])),data.get('priorArchiveUsed'),role,method,elapsed,data.get('count'),data.get('note'),data.get('snapshotDay'),data.get('error'),data.get('status'),flush=True)
            assert data.get('count') and len(data['items'])==min(50,data['count']) and data['priorArchiveUsed']>0
            if role=='view':expect(btn).to_have_count(0)
            receipt=page.locator('[data-pool-receipt="quant"]')
            expect(receipt).to_contain_text('主动重算' if method=='POST' else '读取结果',timeout=15000)
            if not receipt.evaluate('el=>el.open'):receipt.locator('summary').click()
            text=receipt.inner_text()
            assert all(v in text for v in ['范围回退 否','收盘冻结 否','归档缺失 否','保留快照 否','2026-12-21',
             '接口报告数量 '+str(data['count'])+' 只',data['note']]),text[:350]
            assert data['stockSnapshotAt']==stock['at'] and data['stockSnapshotVersion']==stock['snapshotVersion']
            assert all(data[k] is False for k in ('marketFrozen','boardFallback','freezeUnavailable','snapshotRetained'))
            items=[]
            for r in data['items']:
                code=r['code']
                card=page.locator('.fy-stock-card[data-code="'+code+'"]').first
                expect(card).to_be_visible()
                assert r['price']==batch[code]['price'] and r['quoteAt']==batch[code]['quoteAt']
                assert r['canTrade'] is r['canNotify'] is False and r['quoteUse']=='base-research-only'
                assert r.get('hit') and [h['id'] for h in r['hit']]==r['hitIds']
                if r.get('historyScope')=='previous-settled-session':
                    assert r['historyThrough']=='2026-12-18' and not set(r['hitIds'])&{1,3,4}
                    assert r['turnoverRatio'] is None and r['historyReceivedAt']<=r['quoteAt']
                    expect(card).to_contain_text('历史日线截至 2026-12-18')
                items.append({k:r.get(k) for k in ['code','price','score','quoteAt','hitIds','historyThrough','historyReceivedAt','historyScope','historySource','hit']})
            if rows:assert items==rows[0]['items']
            page.wait_for_function('document.documentElement.scrollWidth<=innerWidth',timeout=5000)
            rows.append(dict(role=role,width=page.viewport_size['width'],method=method,text=text,at=int(time.time()*1000),elapsed=elapsed,
                 data={k:v for k,v in data.items() if k not in ['items','sectorView']},instant=sum(bool(r['currentCardObservation']['quote']) for r in data['items']),**({'items':items} if not rows else {})))
    assert 'push' not in events.read_text()
    assert any(x.get('historyScope')=='previous-settled-session' for x in rows[0]['items'])
    return dict(rows=rows,scope='restored public snapshots, local research, no live confirmation',inputHash=hashlib.sha256((root/'stocks_snapshot.json').read_bytes()).hexdigest())
if __name__=='__main__':main(verify,prepare)
