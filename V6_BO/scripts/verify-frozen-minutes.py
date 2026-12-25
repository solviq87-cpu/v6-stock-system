"""Replay a retained Sina response at its original receipt time, only in the isolated server."""
import hashlib,json,os,re,subprocess,sys,tempfile
from pathlib import Path
from unittest.mock import patch
from verify_pages85 import main,local_pair,wait_for_scan,expect,chart_ticks,chart_preopen,chart_clock

digest='d56984bd580c17039b00261b249b11adeb67f391643cb255bab31a1abc4eda1b'
received=1797901274182

cache=None
restore=False

def isolated(launch):
    def start(*args,**kwargs):
        if not restore:
            raw=Path(os.environ['FAYO_MINUTE_RAW']).read_bytes()
            assert hashlib.sha256(raw).hexdigest()==digest
        spawn=subprocess.Popen
        def hook(cmd,*a,**kw):
            if cmd==['node','--require',str(args[0]/'replay.cjs'),'server.js']:
                root=Path(kw['cwd'])
                assert root==args[0] and kw['env']['V6_ISOLATED_BOOT_SMOKE']=='1'
                if cache:kw['env']['V6_KLINE_CACHE_DIR']=str(cache)
                if not restore:(root/'receipt.raw').write_bytes(raw)
                (root/'minute.cjs').write_text("""
const fs=require('node:fs');
const api=require('./src/research/shortline-quote-fallback');
const create=api.createShortlineQuoteFallback;
api.createShortlineQuoteFallback=()=>create({clock:()=>"""+str(received)+""",request:async url=>{
 if(url!=='https://quotes.sina.cn/cn/api/jsonp_v2.php/var%20series=/CN_MarketDataService.getKLineData?symbol=sh600276&scale=5&ma=no&datalen=240')throw Error('offline');
 fs.appendFileSync('minute-reads','1');
 return {raw:fs.readFileSync('receipt.raw')};
}});
""")
                if restore:
                    (root/'minute.cjs').write_text("""
const api=require('./src/research/shortline-quote-fallback');
api.createShortlineQuoteFallback=()=>({readIntraday(){
 require('node:fs').appendFileSync('minute-reads','1');
 throw Error('offline restart');
}});
""")
                cmd=cmd[:-1]+['--require','./minute.cjs','server.js']
            return spawn(cmd,*a,**kw)
        with patch.object(subprocess,'Popen',hook):
            return chart_preopen(launch)(*args,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    meta=wait_for_scan(editor,base,token)['closeScan']
    results=[]
    for p,entry,role,key in [(editor,'/','edit',token),(viewer,'/m','view',visitor)]:
        if role=="view":p.set_viewport_size(dict(width=375,height=930))
        chart_clock(p)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        p.goto(base+entry,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        def click(node):
            node.tap() if p.viewport_size['width']<500 else node.click()
        origin=p.locator('.view.active').get_attribute('id')
        click(p.locator('#searchBtn'))
        p.locator('#searchInput').fill('600276')
        pat=re.compile(r'/api/kline\?')
        read=p.locator('#chartReadout')
        bars=p.locator('#kline [data-candle]')
        tab=lambda mode:p.locator('#kTabs [data-k="'+mode+'"]')
        with p.expect_response(pat) as resp:
            click(p.locator('#searchResults [data-stock]').filter(has_text='600276').first)
        d=resp.value.json()
        assert d['code']=='600276' and d['historicalOnly']
        expect(p.locator('#stockCode')).to_have_text('600276')
        expect(read).to_contain_text('收 45.17')
        click(tab('week'))
        expect(read).to_contain_text('周K · 前复权')
        from datetime import date
        weeks={date.fromisoformat(x['date']).isocalendar()[:2] for x in d['rows']}
        expect(bars).to_have_count(len(weeks))
        week_ticks=chart_ticks(p)
        counts={}
        for step in [5,15,30,60]:
            with p.expect_response(pat) as minute:
                click(tab(str(step)+'m'))
            data=minute.value.json()
            print('restart' if restore else 'initial',role,step,data.get('status'),data.get('archiveStatus'),flush=True)
            assert data['status']=='observed' and len(data['minuteBars'])==48,(data.get('status'),data.get('error'))
            if cache:assert data.get('archiveStatus')==('restored' if restore else 'stored'),data.get('archiveStatus')
            raw=data['minuteBars']
            assert all(r['rawHash']==digest and r['knownAt']==received for r in raw)
            expect(bars).to_have_count(240//step)
            expect(read).to_contain_text(str(step)+'分钟 · 未复权 · V6/sina')
            click(bars.last)
            tail=raw[-(step//5):]
            text=read.inner_text()
            assert '2026-12-21 15:00' in text and '收 45.17' in text and '成交量 '+str(sum(x['volume'] for x in tail))+' 股' in text,text
            counts[str(step)]=dict(bars=bars.count(),last=text,ticks=chart_ticks(p))
        def wrong_day(route):
            res=route.fetch()
            route.fulfill(response=res,json={**res.json(),'day':'2026-12-18'})
        p.route(pat,wrong_day,times=1)
        click(tab('5m'))
        expect(read).to_contain_text('已隔离')
        expect(bars).to_have_count(0)
        click(tab('day'))
        expect(read).to_contain_text('日K · 前复权')
        assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
        results.append(dict(role=role,width=p.viewport_size['width'],week=len(weeks),weekTicks=week_ticks,periods=counts,wrongDayRejected=True,dailyRestored=True))
        p.close()
    if restore:assert not (root/'minute-reads').exists()
    else:assert (root/'minute-reads').read_text()=='1'
    return dict(day=meta['day'],displayReplay="2026-12-22T09:05:00+08:00",browserReplay="2026-12-22T09:06:00+08:00",live=False,snapshot=meta['snapshotId'],code='600276',rawHash=digest,receivedAt=received,
                rawReads=int(not restore),results=results,scope='隔离回放新浪原响应，仅错日为负控。非自然盘中或全市场覆盖。')

if __name__=='__main__':
    if '--restart' not in sys.argv:
        main(verify,isolated)
    else:
        output=Path(sys.argv[1])
        with tempfile.TemporaryDirectory() as temp:
            cache=Path(temp)/'history'
            cache.mkdir(mode=0o700)
            def inventory():
                return {p.name:dict(bytes=p.stat().st_size,sha256=hashlib.sha256(p.read_bytes()).hexdigest(),
                                    mtime=p.stat().st_mtime_ns) for p in cache.rglob('*.gz')}
            for restore in (False,True):
                sys.argv[1]=str(Path(temp)/('restart' if restore else 'first'))
                main(verify,isolated)
                result=json.loads(Path(sys.argv[1]).read_text())
                if not restore:
                    first=result
                    files=inventory()
                    assert set(files)=={'stock-600276-5m.json.gz','links-600276.json.gz'}
                else:
                    assert files==inventory() and result=={**first,'rawReads':0}
            with output.open('x') as out:
                json.dump(dict(first=first,offlineRestart=result,unchangedFiles=files),out,ensure_ascii=False,indent=2)
