"""EV14. Corrupt a copied response in Chromium only, then retry against the untouched worker."""
from pathlib import Path
import json,sys
from verify_brief58 import main,local_pair
from verify_pages85 import prepare,wait_for_scan
from playwright.sync_api import expect

def verify(browser,base,password,root):
    report=json.loads(Path(sys.argv[1]).with_name('scan97.json').read_text())
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(editor,base,token)['closeScan']
    assert report['snapshot']==meta['snapshotId']
    results=[]
    for p,role,key,kind,path,label in [(editor,'edit',token,'matches','v6/matches','全部命中'),(viewer,'view',visitor,'quant','quant-picks','量化发现')]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.goto(base+'/nova/index.html#/opportunities/all',wait_until='domcontentloaded')
        directory=p.locator('.fy-signal-directory').first
        directory.locator('summary').first.click()
        directory.get_by_role('searchbox').fill(label)
        directory.get_by_role('button',name=label).click()
        panel=p.locator('[data-close-scan="'+kind+'"]').first
        expect(panel).to_contain_text('已读 50/',timeout=30000)
        first=panel.locator('[data-close-code]').evaluate_all('nodes=>nodes.map(x=>x.dataset.closeCode)')
        assert len(first)==50
        seen=[]
        def damage(route):
            response=route.fetch()
            data=response.json()
            assert data['offset']==50
            row=data['items'][0]
            if role=='edit':
                row['ruleEvidence']=data['items'][1]['ruleEvidence']
            else:
                row['ruleEvidence']['reasons'][0]['state']='unknown' if row['ruleEvidence']['reasons'][0]['state']!='unknown' else 'miss'
            seen.append(row['code'])
            route.fulfill(response=response,json=data)
        p.route(base+'/api/'+path+'?scope=close&**cursor=*',damage,times=1)
        panel.get_by_role('button',name='加载更多',exact=True).click()
        expect(panel).to_contain_text('本页未计入，不能判为零命中。')
        expect(panel).to_contain_text('已保留前 50 条')
        assert first==panel.locator('[data-close-code]').evaluate_all('nodes=>nodes.map(x=>x.dataset.closeCode)')
        panel.get_by_role('button',name='重试',exact=True).click()
        expect(panel).to_contain_text('已读 100/')
        line=panel.locator('[data-close-code="'+seen[0]+'"]')
        line.locator('summary').click()
        expect(line.locator('[data-scan-risk]')).to_be_visible()
        expect(line).to_contain_text('未命中 · 条件要求')
        results.append(dict(role=role,kind=kind,code=seen[0],retained=len(first),restored=panel.locator('[data-scan-risk]').count()))
    assert not events.read_text()
    return dict(**report,recovery=results)
if __name__=='__main__':
    main(verify,prepare)
