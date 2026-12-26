"""Read auction and preseal from both paths using the original public files."""
from verify_brief58 import local_pair,main,expect
from pathlib import Path
import sys,shutil,json,time

def prepare(original):
    def launch(root,*args,**kwargs):
        for name in ('stocks_snapshot','ztPool_snapshot','auction_snapshot','auction_log','sentinel_log'):
            shutil.copyfile(Path(sys.argv[2])/(name+'.json'),root/(name+'.json'))
        return original(root,*args,**kwargs)
    return launch

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    batch=json.loads((root/'stocks_snapshot.json').read_text())
    auction=json.loads((root/'auction_snapshot.json').read_text())
    opening={x['code']:x['fourteenAuctionEvidence'] for x in auction['auction']['strong']}
    result=[]
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.set_default_timeout(20000)
        for name,route,api in [('竞价引力','auction','auction-resonance'),('封板前哨','preseal','preseal')]:
            page.goto(base+'/nova/index.html#/opportunities/all',wait_until='domcontentloaded')
            directory=page.locator('.fy-signal-directory').first
            if not directory.evaluate('el=>el.open'):directory.locator('summary').first.click()
            directory.get_by_role('searchbox').fill(name)
            button=directory.get_by_role('button',name=name)
            if route=='preseal' and role=='view':
                expect(button).to_have_count(0)
                denied=page.request.get(base+'/api/preseal',headers=dict(origin,Authorization='Bearer '+token)).json()
                assert denied['locked'] and not denied.get('items')
                result.append(dict(role=role,route=route,denied=True))
                continue
            def read():
                return page.expect_response(lambda r:'/api/'+api+'?' in r.url and 'archiveOnly' not in r.url,timeout=30000)
            with read() as q:button.click()
            page.wait_for_url('**#/opportunities/'+route)
            data=q.value.json()
            print(role,route,data.get('count'),data.get('note'),data.get('error'),flush=True)
            assert data['items'] and (route=='preseal' or data['count']==len(data['items']))
            cards=page.locator('.fy-pool-board .fy-stock-card[data-code]')
            expect(cards).to_have_count(len(data['items']),timeout=20000)
            text=cards.evaluate_all('els=>Object.fromEntries(els.map(el=>[el.dataset.code,el.innerText]))')
            if route=='auction':
                assert data['stockSnapshotVersion']==batch['snapshotVersion']
                assert data['auctionEvidence']['capturedAt']==auction['auction']['signalObservedAt']
                for r in data['items']:
                    e=r['openingEvidence']
                    assert all(e[k]==opening[r['code']][k] for k in ('code','price','quoteAt','amount','receivedAt'))
                    assert '非即时确认' in text[r['code']] and '风险与观察' in text[r['code']]
            else:
                expect(page.locator('[data-preseal-event]')).to_have_count(len(data['items']))
                summary=page.locator('[data-preseal-day]')
                expect(summary).to_contain_text('保留记录，待复核')
                assert all('不代表可成交' in t and '原信号 日期未知' not in t for t in text.values())
                assert data['sourceRecheckPending'] and data['sealedN']>=data['preN']>0
            page.go_back()
            tools=page.get_by_text('更多筛选与工具',exact=True).first
            expect(tools).to_be_visible()
            if not tools.evaluate('el=>el.closest("details")?.open'):tools.click()
            page.locator('select[aria-label="选择股票池"]').select_option(route)
            page.wait_for_url('**#/opportunities/'+route)
            expect(cards).to_have_count(len(data['items']),timeout=20000)
            assert sorted(cards.evaluate_all('els=>els.map(el=>el.dataset.code)'))==sorted(text)
            result.append(dict(route=route,role=role,width=page.viewport_size['width'],at=int(time.time()*1000),directory=True,aggregate=True,
                data={k:v for k,v in data.items() if k not in ('items','sectorView','sentinel')},text=text))
    assert not events.read_text()
    return dict(paths=result)
if __name__=='__main__':main(verify,prepare)
