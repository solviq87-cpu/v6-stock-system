"""Read-only refresh on frozen and detailed pages with an archived market snapshot."""
import json,os
from pathlib import Path
from verify_pages85 import prepare as archive,wait_for_scan
from verify_momentum200 import replay_at
from urllib.parse import urlsplit
from verify_brief58 import main,local_pair,expect


def prepare(original):
    assert os.environ.get('V6_CLOSE_HISTORY_DIR')
    return replay_at(original,1797768000000,archive)  # 2026-12-20 20:00 CST


def verify(browser,base,password,root):
    editor,viewer,key,visitor,_,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(editor,base,key)['closeScan']
    sample=json.loads((Path(os.environ['FAYO_DATA_ROOT'])/'fayo-quotes/quotes.json').read_text())[:50]
    rows=[]
    for p,token,role in [(viewer,visitor,'view'),(editor,key,'edit')]:
        p.clock.set_fixed_time((scan['knownAt']+60000)/1000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        errors,writes=[],[]
        def track(req):
            if req.method!='GET' and urlsplit(req.url).path.startswith('/api/'):
                writes.append(req.method)
        p.on('request',track)
        p.on('pageerror',lambda err:errors.append(str(err)))
        p.goto(base+('/m' if role=='view' else '/'),wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话 · 只读身份' if role=='view' else '当前会话 · 编辑身份',timeout=30000)
        def press(button):
            button.tap(timeout=6000) if role=='view' else button.click(timeout=6000)
        def read(button):
            with p.expect_response(lambda r:urlsplit(r.url).path=='/api/state' and r.request.method=='GET',timeout=8000) as response:
                press(button)
            assert response.value.ok
            return response.value.json()
        press(p.locator('#refreshCapsule'))
        pause,once,state,note=map(p.locator,['#pauseBtn','#refreshNow','#capState','#degradeNote'])
        press(pause)
        expect(state).to_contain_text('已暂停')
        before=p.locator('#keySub').text_content()
        assert '16:15:00 北京时间' in before and '指数行情时点 未核实' in before
        p.route('**/api/state*',lambda route:route.abort(),times=1)
        press(once)
        expect(state).to_contain_text('已暂停 · 读取失败')
        expect(note).to_contain_text('自动重试已暂停')
        assert before.split('页面收件时间')[0]==p.locator('#keySub').text_content().split('页面收件时间')[0]
        data=read(once)
        expect(once).to_be_enabled()
        expect(pause).to_have_text('恢复本地展示')
        expect(state).to_contain_text('已暂停')
        assert data['closeScan']['snapshotId']==scan['snapshotId']
        expect(note).not_to_be_visible()
        expect(state).to_have_text('已暂停 · 休市快照')
        assert '收盘宽度时点' in before and scan['day'] in before
        assert before.split('页面收件时间')[0]==p.locator('#keySub').text_content().split('页面收件时间')[0]
        # A separate adapter control with archived quotes. Never publish it as a real signal.
        assert p.evaluate("""([data,sample])=>{
          const {liveStocks,mapMarket}=window.TianShuAPI._test;
          const stocks=liveStocks(),before=JSON.stringify(stocks);
          const pair=sample.filter(r=>!stocks.some(s=>s.code===r.code)).slice(0,2);
          if(pair.length!==2)return false;
          const state={...data,dashboard:{...data.dashboard,rows:[pair[0]]},signals:[pair[1]]};
          const staged=mapMarket(state,null,true);
          return !!staged&&!staged.home.length&&!staged.radar.length&&JSON.stringify(stocks)===before;
        }""",[data,sample])
        read(pause)
        expect(state).not_to_contain_text('已暂停')
        expect(once).to_be_enabled()
        p.goto(base+'/nova/index.html#/pulse/market-overview',wait_until='domcontentloaded')
        refresh=p.get_by_role('button',name='刷新云端数据')
        expect(refresh).to_be_enabled(timeout=25000)
        read(refresh)
        expect(p.get_by_text('已读取云端状态，报价原始时点见页面',exact=True).first).to_be_visible()
        assert not errors and not writes
        rows.append(dict(role=role,width=p.viewport_size['width'],failurePreservedClock=True,
                         manualKeptPause=True,resumeRead=True,detailRead=True,stagingIsolated=True,writes=0,errors=0))
        p.close()
    assert not events.read_text()
    return dict(rows=rows,pushCalls=0,live=False,day=scan['day'],snapshot=scan['snapshotId'],market=scan['market'])


if __name__=='__main__':
    main(verify,prepare)
