"""Original isolated quant GET after the instant TTL. Never counts as natural trading."""
from verify_brief58 import main,local_pair,expect
from verify_momentum200 import replay_at
from pathlib import Path
from datetime import datetime,timedelta,timezone
import runpy,os,shutil,json,hashlib

root=Path(os.environ['FAYO_DATA_ROOT'])
archive=root/'opening123-1797908417315.json'
snapshot=json.loads(archive.read_bytes())
at=snapshot['at']+30000
seed=runpy.run_path(str(Path(__file__).with_name('verify-1149-intraday.py')))['seed_roster']

def prepare(original):
    def launch(directory,*args,**kw):
        seed(root/'roster',directory,'2026-12-22')
        shutil.copytree(root/'tx',directory/'.kline_cache')
        shutil.copyfile(archive,directory/'stocks_snapshot.json')
        return replay_at(original,at,lambda start:start)(directory,*args,**kw)
    return launch

def verify(browser,base,password,directory):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=directory/'wash-events'
    events.write_text('')
    rows={r['code']:r for r in snapshot['rows']}
    views=[]
    for page,role,key,route in [(editor,'edit',token,'/'),(viewer,'view',visitor,'/m')]:
        page.clock.set_fixed_time((at+30000)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        with page.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as response:
            page.goto(base+route,wait_until='domcontentloaded')
        dash=response.value.json()['dashboard']
        assert dash['observedAt']==snapshot['at'] and dash['snapshotVersion']==snapshot['snapshotVersion']
        stamp=datetime.fromtimestamp(snapshot['at']/1000,timezone(timedelta(hours=8))).isoformat(' ',timespec='milliseconds')[:23]+' 北京时间'
        clocks={}
        for card in ('C01','C02','C38','C17'):
            if card=='C01':page.locator('#refreshCapsule').click()
            if card=='C17':page.locator('[data-go=opp]:visible').first.click()
            panel=page.locator('[data-state-card="'+card+'"]:visible')
            panel.locator('summary').click()
            line=panel.locator('[data-state-field="dashboard.observedAt"]')
            expect(line).to_contain_text(stamp)
            clocks[card]=line.inner_text()
            if card=='C01':page.locator('#drawerClose').click()
        tab=page.locator('#poolTabs [data-pool="1"]')
        with page.expect_response(lambda r:r.url.startswith(base+'/api/quant-picks?') and r.request.method=='GET') as resp:
            tab.tap() if role=='view' else tab.click()
        data=resp.value.json()
        print(role,data.get('status'),data.get('count'),data.get('note'),flush=True)
        assert data['items'] and data['stockSnapshotVersion']==snapshot['snapshotVersion']
        matches=[]
        for item in data['items']:
            code=item['code']
            obs=item['currentCardObservation']
            b=obs['baseQuote']
            assert obs['quote'] is None and b and b['price']==rows[code]['price'] and b['quoteAt']==rows[code]['quoteAt']
            assert b['canTrade'] is b['canNotify'] is False and b['quoteUse']=='display-only'
            box=page.locator('#poolList .face-quote').filter(has_text=code).locator('[data-pool-observation]')
            expect(box).to_contain_text('10 分钟基础价',timeout=5000)
            text=box.inner_text()
            assert '仅供观察' in text and '独立观察' not in text and f"{b['price']:.2f}" in text and b['quoteSource'] in text
            assert box.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
            matches.append(dict(code=code,text=text,quoteAt=b['quoteAt'],price=b['price'],recordId=b['quoteRecordId']))
        assert len(matches)==len(data['items'])==10
        # No second GET or synthetic price. The existing visibility handler must expire the display.
        page.clock.set_fixed_time((max(m['quoteAt'] for m in matches)+600001)/1000)
        after=page.evaluate('''()=>{
            document.dispatchEvent(new Event("visibilitychange"));
            return [document.querySelector("#poolStamp").textContent,document.querySelector("#poolList").innerText.slice(0,100),
                    [...document.querySelectorAll("[data-pool-observation]")].map(n=>n.textContent)]
        }''')
        print(after,flush=True)
        assert after==['已过期','命中快照研究期限已到，请重新读取。',[]]
        assert data['scanCoverage']['evaluated']==26
        views.append(dict(width=page.viewport_size['width'],role=role,rows=matches,after=after,clocks=clocks,evaluated=26))
    assert not events.read_text()
    return dict(views=views,historyFiles={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted((root/'tx').glob('*.json'))},
                snapshotVersion=snapshot['snapshotVersion'],archiveSHA256=hashlib.sha256(archive.read_bytes()).hexdigest(),live=False,physicalDevice=False)

if __name__=='__main__':main(verify,prepare)
