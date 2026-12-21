"""Same-scope shortline feedback from verified archived and current THS pools."""
import sys,shutil,json,subprocess,os,time
from pathlib import Path
from unittest.mock import patch
from verify_brief58 import main,expect,local_pair

def prepare(original):
    def launch(root,*a,**kw):
        folder=root/'data/shortline-research'
        folder.mkdir(parents=True)
        shutil.copyfile(Path(sys.argv[2])/'research.json',folder/'research.json')
        real=subprocess.Popen
        def start(args,**opts):
            opts['env'].update(NODE_USE_ENV_PROXY='1',NODE_USE_SYSTEM_CA='1')
            return real(args,**opts)
        with patch.object(subprocess,'Popen',start):return original(root,*a,**kw)
    return launch

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    file=root/'data/shortline-research/research.json'
    original=file.read_bytes()
    market=json.loads(original)['state']['market']
    prior=next(p for x in market if x['date']=='2026-12-18' for p in x['structurePools'] if p['provider']=='ths-backfill')
    codes={r['code'] for r in prior['sealed']}
    assert prior['complete'] and len(codes)==prior['totalCount']
    assert view.request.get(base+'/api/shortline',headers=dict(origin,Authorization='Bearer '+visitor)).json()['locked']
    rows=[]
    mobile=browser.new_page(service_workers='block',viewport={'width':390,'height':900},is_mobile=True,has_touch=True)
    for p in (edit,mobile):
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        with p.expect_response(lambda r:'/api/shortline?' in r.url and 'scope=close' not in r.url,timeout=40000) as q:
            p.goto(base+'/nova/index.html#/opportunities/shortline',wait_until='domcontentloaded')
        data=q.value.json()
        print(q.value.status,str(data)[:1250],flush=True)
        e=data['evidence']
        assert e['scope']==prior['scope'] and e['source']==prior['source']
        assert e['priorCount']==len(codes) and set(e['continued'])<=codes and e['priorKnownAt']==prior['knownAt']
        assert len(e['continued'])/len(codes)==data['strongPositiveRate']
        assert data['canNotify'] is data['canTrade'] is data['liveCertified'] is False
        assert not data['screening']['bound'] and not data['candidates']
        assert data['screening']['excluded'] is None and data['screening']['unjudged'] is None
        panel=p.locator('[data-shortline-batch]')
        expect(panel).to_contain_text('同花顺涨停聚焦',timeout=15000)
        text=panel.inner_text()
        assert '排除 0 只' not in text and format(100*data['strongPositiveRate'],'.2f')+'%' in text
        assert all(t in text for t in [e['day'],e['priorDay'],data['cycle']['stage'],data['note'],data['timing']['note'],*e['continued']])
        p.wait_for_function('document.documentElement.scrollWidth<=innerWidth',timeout=5000)
        rows.append(dict(width=p.viewport_size['width'],data=data,text=text,at=int(time.time()*1000)))
    assert original==file.read_bytes() and not events.read_text()
    return dict(rows=rows,viewerDenied=True,archiveUnchanged=True)
if __name__=='__main__':main(verify,prepare)
