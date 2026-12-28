"""SYS42. Read all original close-match pages and compare each rule to its scan receipt."""
import hashlib,json,sys,tempfile,time
from pathlib import Path
from unittest.mock import patch
from playwright.sync_api import expect
import verify_sector64 as host
from verify_restore61 import local_pair

def validate(browser,root,base,password):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    assert events.read_text() in ('push;push;','push;','')
    events.write_text('')
    for _ in range(120):
        state=editor.request.get(base+'/api/state',headers=headers).json()
        if state.get('closeScan'):break
        time.sleep(1)
    meta=state['closeScan']
    day=meta['day']
    assert day=='2026-12-18' and meta['historicalOnly'] and not meta['liveCertified']
    url=base+'/api/v6/matches'
    scope='?scope=close&day='+day+'&limit=50'
    first=editor.request.get(url+scope,headers=headers).json()
    cursor=first['nextCursor']
    assert cursor and first['snapshotId']==meta['snapshotId']
    bad=['?day='+day,'?scope=live&scope=close','?cursor='+cursor,'?limit=1&limit=2',
         scope+'&scope=close',scope+'&board=all&board=all',scope+'&cursor='+cursor+'&cursor=',
         scope+'&cursor='+cursor.replace('matches-','quant-'),scope+'&cursor='+cursor.replace(meta['snapshotId'],'0'*24),
         scope.replace(day,'2026-12-17')+'&cursor='+cursor]
    roles={}
    for page,role,credential in [(editor,'edit',token),(viewer,'view',visitor)]:
        auth=dict(origin,Authorization='Bearer '+credential)
        for q in bad:
            reply=page.request.get(url+q,headers=auth).json()
            assert reply.get('ok') is False and 'items' not in reply,(role,q)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(credential)+");localStorage.setItem('qd_role','"+role+"')")
        page.set_default_timeout(30000)
        page.goto(base+'/nova/index.html#/opportunities/matches',wait_until='domcontentloaded')
        panel=page.locator('[data-close-scan="matches"]')
        expect(panel).to_contain_text(meta['snapshotId'])
        rows=panel.locator('[data-close-code]')
        expect(rows).to_have_count(50)
        if role=='edit':
            page.route(url+scope+'&cursor='+cursor,lambda route:route.abort('connectionreset'),times=1)
            panel.get_by_role('button',name='加载更多').click()
            expect(panel.get_by_role('button',name='重试',exact=True)).to_be_visible()
            expect(rows).to_have_count(50)
        all_items=first['items'][:]
        counts=[len(all_items)]
        while len(all_items)<first['totalStocks']:
            with page.expect_response(lambda r:r.url.startswith(url+scope+'&cursor=')) as next_page:
                panel.get_by_role('button',name='重试' if role=='edit' and len(counts)==1 else '加载更多',exact=True).click()
            part=next_page.value.json()
            assert part['snapshotId']==meta['snapshotId'] and part['offset']==len(all_items) and part['items']
            all_items.extend(part['items'])
            counts.append(len(part['items']))
            expect(rows).to_have_count(len(all_items))
        seen=rows.evaluate_all('nodes=>nodes.map(n=>[n.dataset.closeCode,n.dataset.conditions])')
        assert seen==[[r['code'],','.join(h['id'] for h in r['hit'])] for r in all_items]
        assert len({r[0] for r in seen})==meta['counts']['matched']
        hits=[sum(str(i) in r[1].split(',') for r in seen) for i in range(1,7)]
        assert hits==[r['hits'] for r in meta['ruleCoverage']] and sum(hits)==first['totalSignals']
        roles[role]=dict(pages=counts,hits=hits,totalSignals=sum(hits),rejections=len(bad),
            sha256=hashlib.sha256(json.dumps(seen).encode()).hexdigest(),retried=role=='edit')
    assert roles['edit']['sha256']==roles['view']['sha256'] and not events.read_text()
    return dict(day=day,batch=meta['snapshotId'],counts=meta['counts'],roles=roles,live=False,allStrategies=False)

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp,patch.object(host,'validate',validate):
        result=host.run(Path(sys.argv[1]).resolve(),Path(tmp))
        print(json.dumps(result,ensure_ascii=False,indent=2))
