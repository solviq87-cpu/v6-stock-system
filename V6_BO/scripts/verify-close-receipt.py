"""Replay the retained board into the read-only closing session. No live close claim."""
from verify_brief58 import main,local_pair,expect
from pathlib import Path
from datetime import datetime,timezone,timedelta
import sys,hashlib,json,runpy,shutil,subprocess,time
from unittest.mock import patch

frozen=runpy.run_path(str(Path(__file__).with_name('verify-frozen-base.py')))
snapshot=frozen['snapshot']
at=frozen['at']
close=int(datetime.fromisoformat('2026-12-22T15:05:00+08:00').timestamp()*1000)


zero='--one-nonhit' in sys.argv
limit=0 if zero else 10
history='000521.json'

def prepare(original):
    def launch(directory,*args,**kw):
        frozen['seed'](frozen['root']/'roster',directory,'2026-12-22')
        if zero:
            (directory/'.kline_cache').mkdir()
            shutil.copyfile(frozen['root']/'tx'/history,directory/'.kline_cache'/history)
        else:
            shutil.copytree(frozen['root']/'tx',directory/'.kline_cache')
        shutil.copyfile(frozen['archive'],directory/'stocks_snapshot.json')
        clock=directory/'clock.cjs'
        clock.write_text("""
const Native=Date,start=Native.now();
let base="""+str(at)+""";
const timer=setInterval(()=>{
 if(require('node:fs').existsSync('advance-clock')){
   clearInterval(timer);
   base="""+str(close)+""";
 }
},100);
global.Date=class extends Native {
 static now(){return Native.now()-start+base}
 constructor(...args){super(...(args.length?args:[global.Date.now()]))}
};
""")
        popen=subprocess.Popen
        def shift(command,*args,**kwargs):
            assert command==['node','server.js'] and kwargs['cwd']==directory and kwargs['env']['V6_ISOLATED_BOOT_SMOKE']=='1'
            return popen(['node','--require',str(clock),'server.js'],*args,**kwargs)
        with patch.object(subprocess,'Popen',shift):
            return original(directory,*args,**kw)
    return launch


def verify(browser,base,password,directory):
    editor=browser.new_page()
    auth=editor.request.post(base+'/api/lock/unlock',headers={'Origin':base},data=dict(role='edit',password=password,fp='FAYO_WASH_EDITOR')).json()
    headers={'Origin':base,'Authorization':'Bearer '+auth['token']}
    events=directory/'wash-events'
    events.write_text('')
    url=base+'/api/state'
    before=editor.request.get(url,headers=headers).json()
    assert before['closeSession'] is None and before['marketClock']['trading']
    data=editor.request.get(base+'/api/quant-picks?board=all&max=50',headers=headers).json()
    assert len(data['items'])==limit and data['stockSnapshotVersion']==snapshot['snapshotVersion']
    (directory/'advance-clock').touch()
    time.sleep(.4)
    assert not events.read_text()
    editor,viewer,token,visitor,_,headers=local_pair(browser,base,password)
    # Isolated device request and approval invoke the private hook before page reads.
    assert events.read_text()=="push;push;"
    events.write_text("")
    after=editor.request.get(url,headers=headers).json()
    assert not after['marketClock']['trading']
    zone=timezone(timedelta(hours=8))
    views=[]
    for page,role,key,route in [(editor,'edit',token,'/'),(viewer,'view',visitor,'/m')]:
        page.clock.set_fixed_time((close+60000)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        with page.expect_response(lambda r:r.url.split('?')[0]==url) as response:
            page.goto(base+route,wait_until='domcontentloaded')
        state=response.value.json()
        archive=state['closeSession']
        assert state['sessionRole']==role and archive['day']=='2026-12-22' and archive['archiveOnlyRead']
        pools=archive['cards']
        names=dict(quant='量化',auction='竞价',intraday='盘中',matches='全部命中')
        if role=='edit':names.update(wash='洗盘',preseal='封板',shortline='短线')
        assert pools.keys()==names.keys()
        matches=pools['matches']
        assert matches['ok'] and matches['matchListComplete'] and matches['snapshotDay']==archive['day']
        assert matches['snapshotId']==data['snapshotId'] and matches['asOf']==data['asOf']
        assert not matches['completeForScope'] and matches['totalScanned']==(1 if zero else 26),str(matches)[:700]
        codes=[r['code'] for r in matches['items']]
        assert codes==[r['code'] for r in data['items']] and len(codes)==limit
        stamp=datetime.fromtimestamp(matches['asOf']/1000,zone).strftime('%H:%M:%S')
        for k,pool in pools.items():
            if k!='matches':assert pool['freezeUnavailable'] and not pool['snapshotRetained'] and pool['items']==[]
        summary='；'.join(name+(' '+stamp+f' 本页 {limit} 条（覆盖未确认）' if k=='matches' else ' 未提供同日归档') for k,name in names.items())
        cards={}
        for card in ('C01','C02','C38','C17'):
            if card=='C01':page.locator('#refreshCapsule').click()
            if card=='C17':page.locator('[data-go="opp"]:visible').first.click()
            panel=page.locator('[data-state-card="'+card+'"]:visible')
            panel.locator('summary').click()
            lines=panel.locator('[data-state-field]').evaluate_all('els=>Object.fromEntries(els.map(e=>[e.dataset.stateField,e.innerText.split(" · ")[1]]))')
            assert lines['closeSession']==archive['day']+'（只读）' and lines['closeSession.cards']==summary,lines
            assert lines['snapshotDay']==(state['snapshotDay'] or '未提供')
            assert panel.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
            cards[card]=lines
            if card=='C01':page.locator('#drawerClose').click()
        assert not errors,errors
        views.append(dict(route=route,width=page.viewport_size['width'],role=role,cards=cards,snapshotDay=state['snapshotDay'],
                          day=archive['day'],archiveOnlyRead=True,unavailable=[k for k in pools if k!='matches'],
                          matches={k:matches[k] for k in ('snapshotId','asOf','snapshotDay','archiveStatus','completeForScope','totalScanned','totalStocks')},codes=codes))
    assert not events.read_text(),events.read_text()[:300]
    return dict(views=views,nonhitHistory={history:hashlib.sha256((frozen["root"]/"tx"/history).read_bytes()).hexdigest()} if zero else None,isolatedPairingHooks=2,pageNotificationHooks=0,physicalDevice=False,clockReplay=[at,close],
                version=data['stockSnapshotVersion'],sourceAt=snapshot['at'],beforeCloseSession=before['closeSession'])


if __name__=='__main__':main(verify,prepare)
