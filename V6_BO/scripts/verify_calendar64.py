"""SYS01. Isolated exchange-calendar replay, no live quotes or production calendar changes."""
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from unittest.mock import patch
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect
from verify_restore61 import launch, HERE

# Historical simulation only. Both the page and the real HTTP process see the same
# Beijing wall clock; Node networking is blocked except for local connections.
PRELOAD = """
const fs=require('node:fs'),net=require('node:net'),RealDate=Date;
const saved=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
  const opt=Array.isArray(args[0])?args[0][0]:args[0];
  if(!['localhost','127.0.0.1','::1'].includes(opt?.host))throw Error('offline');
  return saved.apply(this,args);
};
let base=0,start=0;
function reload(){
 const t=Number(fs.readFileSync('clock','utf8'));
 if(t&&t!==base){base=t;start=RealDate.now();}
}
reload();setInterval(reload,25).unref();
global.Date=class extends RealDate{
 static now(){return base+RealDate.now()-start;}
 constructor(...values){super(...(values.length?values:[global.Date.now()]));}
};
"""


def instant(stamp):
    return dt.datetime.fromisoformat(stamp+'+08:00')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def verify(browser, data, root, external):
    source=HERE.parent/'config/research-calendar-2026.json'
    original=json.loads(source.read_text())
    sessions={s['date']:s['open'] for s in original['sessions']}
    assert len(sessions)==365 and original['runtimeEligible'] is False
    if external:
        trimmed={**original,'from':'2026-12-18'}
        trimmed['sessions']=[s for s in original['sessions'] if s['date']>=trimmed['from']]
        (root/'calendar.json').write_text(json.dumps(trimmed))
        shutil.copy(data/'integration/stats.json',root/'stats.json')
        stages=[('12-18T09:14',False,'12-18T09:15'),('12-18T09:15',True,None),
                ('12-18T11:30',True,None),('12-18T11:31',False,'12-18T13:00'),
                ('12-18T13:00',True,None),('12-18T14:59',True,None),
                ('12-18T15:00',False,'12-21T09:15'),('12-19T00:01',False,'12-21T09:15'),
                ('12-20T10:00',False,'12-21T09:15')]
    else:
        stages=[('10-01T10:30',False,'10-08T09:15'),('10-08T09:30',True,None)]
    def set_clock(label):
        value=instant('2026-'+label)
        (root/'next-clock').write_text(str(int(value.timestamp()*1000)))
        os.replace(root/'next-clock',root/'clock')
        return value
    set_clock(stages[0][0])
    (root/'replay.cjs').write_text(PRELOAD)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    original_popen=subprocess.Popen
    def replay(cmd,**kwargs):
        if external:
            kwargs['env']['V6_TRADING_CALENDAR_FILE']=str(root/'calendar.json')
        return original_popen(['node','--require','./replay.cjs',*cmd[1:]],**kwargs)
    with patch.object(subprocess,'Popen',replay):
        child,password=launch(root,data/'fayo-quotes' if external else None,data/'ob36',data/'fayo-history',port,measure_wash=True)
    report={'calendar':'partial-external-replay' if external else 'bundled','sessions':[]}
    try:
        for _ in range(130):
            assert child.poll() is None
            try:
                with urlopen(base+'/api/lock/status',timeout=.75):break
            except OSError:time.sleep(.2)
        else:raise TimeoutError('temporary server')
        for label,trading,next_label in stages:
            moment=set_clock(label)
            day=moment.date().isoformat()
            time.sleep(.15)
            page=browser.new_page(service_workers='block',timezone_id='Asia/Shanghai')
            page.clock.set_fixed_time(moment)
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            token=page.request.post(base+'/api/lock/unlock',headers={'Origin':base},data={'role':'edit','password':password,'fp':'FAYO_CALENDAR_EDITOR'}).json()['token']
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
            with page.expect_response(lambda r:r.url==base+'/api/state') as reply:
                page.goto(base+'/nova/muse-live.html',wait_until='domcontentloaded')
            state=reply.value.json()
            clock=state['marketClock']
            assert clock['day']==day and clock['openDay']==sessions[day] and clock['trading']==trading,(day,clock)
            expected=int(instant('2026-'+next_label).timestamp()*1000) if next_label else None
            assert clock['nextOpenAt']==expected,(label,clock)
            heading=page.locator('#pillDay')
            text=('交易日：' if sessions[day] else '服务端日期（非交易时段）：')+day
            expect(heading).to_have_text(text,timeout=12000)
            readout=page.locator('#metaMarket')
            expect(readout).to_contain_text('交易中='+str(trading).lower())
            row={'at':label,'date':day,'trading':trading,'openDay':clock['openDay'],'nextOpenAt':clock['nextOpenAt'],'readout':heading.inner_text(),'market':readout.inner_text()}
            if trading:
                assert not state.get('localCloseReview') and not state.get('closeScan')
            if external and label.startswith('12-20'):
                row['closeDay']=state.get('closeSession',{}).get('day')
                assert row['closeDay']=='2026-12-18',row
            print(label,clock,flush=True)
            report['sessions'].append(row)
            page.close()
        assert not (root/'wash-events').exists() or not (root/'wash-events').read_text()
        if external:
            rows=json.loads((root/'stats.json').read_text())['signals']
            expected_rows=json.loads((data/'integration/stats.json').read_text())['signals']
            def by_day(signals):
                assert all(s.get('hist') and s['code']=='002077' and s['type']=='histzt' and not s.get('void') for s in signals)
                return {s['date']:(s['price'],s['prob'],s['nd']['date'],s['nd']['nextPct']) for s in signals}
            assert len(rows)==5 and by_day(rows)==by_day(expected_rows)
            report.update(retainedDates=sorted(by_day(rows)),original=digest(data/'integration/stats.json'),
                          partialFrom=trimmed['from'],uncoveredVoided=0,externalCalendar=digest(root/'calendar.json'))
        return report
    finally:
        child.terminate()
        child.wait(timeout=15)


if __name__=='__main__':
    data=Path(sys.argv[1]).resolve()
    result={'scope':'isolated controlled Beijing clock, not live trading or an externally authenticated schedule',
            'calendarSha256':digest(HERE.parent/'config/research-calendar-2026.json'),'runs':[]}
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        for external in (True,False):
            with tempfile.TemporaryDirectory() as tmp:
                result['runs'].append(verify(browser,data,Path(tmp),external))
        browser.close()
    result['pushCalls']=0
    Path(sys.argv[2]).write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
