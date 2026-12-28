"""C03 FN004. Temporary smoke instance with one real pre-match batch only."""
import json,sys,time,subprocess
from pathlib import Path
from unittest.mock import patch
from verify_brief58 import main,local_pair,expect

def prepare(original):
    def launch(root,*args,**kwargs):
        raw=json.loads(Path(sys.argv[2]).read_text())
        watch=raw['state']['closeWatch']
        start=int(sys.argv[3])
        watch['items']=watch['items'][start:start+2]
        assert len(watch['items'])==2 and watch['day']=='2026-12-18'
        (root/'data').mkdir()
        (root/'data/market-recovery-public.json').write_text(json.dumps(raw))
        real=subprocess.Popen
        def instrument(*a,**kw):
            # Only enable this specific public reader on the otherwise offline server.
            entry=root/'server.js'
            source=entry.read_text()
            gate="previousDay=previousResearchDay(day),network=process.env.V6_ISOLATED_BOOT_SMOKE!=='1'"
            assert source.count(gate)==1
            entry.write_text(source.replace(gate,"previousDay=previousResearchDay(day),batchKey=session.minute<565?'queriedOnce':'freezeOnce',network=!globalThis[batchKey]&&recovery?.closeWatch?.day===previousDay; if(network)globalThis[batchKey]=true"))
            return real(*a,**kw)
        with patch.object(subprocess,'Popen',instrument):
            return original(root,*args,**kwargs)
    return launch

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    endpoint=base+'/api/auction-resonance'
    receipt=None
    for i in range(30):
        tape=edit.request.get(endpoint,headers=headers).json()['auctionObservations']
        assert tape['day']=='2026-12-21' and tape['phase']=='before-match'
        receipt=tape['channels'].get('indicative')
        if receipt:break
        edit.wait_for_timeout(800)
    assert receipt and receipt['requested']==2==sum(receipt[k] for k in ('count','failed','missing')),tape['channels']
    roles={}
    for page,role,token in [(edit,'edit',key),(view,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/auction')
        panel=page.locator('[data-auction-observations]')
        expect(panel).to_contain_text('本轮指示价 · 请求 2 只',timeout=15000)
        result=panel.inner_text()
        for label,field in [('取数失败','failed'),('有效','count'),('缺少有效报价','missing')]:
            assert label+' '+str(receipt[field])+' 只' in result
        roles[role]=dict(width=page.viewport_size['width'],text=result,at=int(time.time()*1000))
    after={}
    if '--cutoff' in sys.argv:
        deadline=tape['matchAt']
        edit.wait_for_timeout(max(0,deadline-int(time.time()*1000)+600))
        report=edit.request.get(endpoint,headers=headers).json()['auctionObservations']
        assert report['phase']=='matched' and not report['indicative'] and not report['indicativeObserved']
        for role,page in [('edit',edit),('view',view)]:
            panel=page.locator('[data-auction-observations]')
            expect(panel).to_contain_text('09:25 集合竞价观察',timeout=6000)
            after[role]=dict(text=panel.inner_text(),at=int(time.time()*1000))
            assert '指示报价' not in after[role]['text']
        after['cutoff']=report['cutoffReceipt']
        file=root/'data/auction-observations/2026-12-21.cutoff.json'
        if file.exists():after['archive']=json.loads(file.read_text())
    names=json.loads((root/'data/market-recovery-public.json').read_text())['state']['closeWatch']['items']
    assert 'push' not in events.read_text(),events.read_text()
    return dict(scope='C03 FN004 one real pre-match batch, 2 public close watch seeds, isolated startup, no signals or execution',
                events=events.read_text(),codes=[r['code'] for r in names],day=tape['day'],observed=tape['asOf'],matchAt=tape['matchAt'],channel=receipt,roles=roles,observations=tape['indicativeObserved'],after=after)
if __name__=='__main__':main(verify,prepare)
