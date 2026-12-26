"""C19 • Real /m and / local entries with synthetic journal records. No provider requests."""
from pathlib import Path
import json,subprocess,sys
from urllib.parse import urlsplit,parse_qs
sys.path.insert(0,str(Path.cwd()/'scripts'))
from verify_brief58 import main,local_pair,expect
if not __debug__:raise RuntimeError('assertions required')
baseline=len(sys.argv)==3 and sys.argv[2]=='--baseline'

SEED="""
const j=require('./src/core/news-evidence-journal'),cut=Date.parse('2026-12-23T15:00:00+08:00');
const row={schemaVersion:1,source:'fixture-source',kind:'original',supersedes:null,sourceRevisionId:'v1',
 url:'https://example.test/fixture',bodyScope:'provider-summary',body:'隔离测试数据，不是真实公告',
 publishedAt:cut-600000,receivedAt:cut-120000,revisedAt:null,securities:['003025'],eventId:'clock',title:'隔离原版'};
const add=(patch,now)=>j.appendBatch(j.ROOT,[{...row,...patch}],{now}).results[0];
const a=add({},cut);
add({eventId:'delay',title:'隔离迟入档',receivedAt:cut-30000},cut+1);
add({eventId:'late',title:'隔离迟接收',receivedAt:cut+2000},cut+3000);
add({eventId:'pm',title:'隔离盘后',publishedAt:cut+5000,receivedAt:cut+6000},cut+7000);
add({kind:'revised',sourceRevisionId:'v2',title:'隔离改关联',supersedes:a.eventHash,
 receivedAt:cut+3601000,revisedAt:cut+3600000,securities:['600000']},cut+3602000);
console.log(cut);
"""

def verify(browser,base,password,root):
    edit,viewer,key,visit,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    t=int(subprocess.check_output(['node','-e',SEED],cwd=root))
    views=[]
    for width in (390,1280):
        p=browser.new_page(service_workers='block',viewport={'width':width,'height':900},has_touch=width<500,is_mobile=width<500,timezone_id='UTC')
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        p.set_default_timeout(12000)
        errors=[]
        p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') and r.request.method=='GET' else r.abort())
        p.on('pageerror',lambda e:errors.append(e.name))
        p.goto(base+('/m' if width<500 else '/'),wait_until='domcontentloaded')
        expect(p.locator('#bootStatus')).to_have_count(0,timeout=35000)
        p.locator('[data-go=opp]:visible').first.click()
        live=p.locator('#newsDigest')
        expect(live).to_contain_text('已读 5/5')
        live.locator('summary').first.click()
        live.get_by_label('全部范围').select_option('申报持仓')
        expect(live.locator('[role=status]').first).to_contain_text('匹配当前事件 0 条')
        empty=live.locator('[role=status]').first.inner_text()
        p.locator('[data-go=review]:visible').first.click()
        d=p.locator('#reviewNews')
        day=p.locator('#reviewDay')
        def query(date,cut,count):
            day.fill(date)
            expect(d).to_have_count(0)
            p.locator('#readReview').click()
            with p.expect_response(lambda r: urlsplit(r.url).path=='/api/research/news-evidence' and parse_qs(urlsplit(r.url).query).get('asOf')==[str(cut)]) as read:
                d.locator('summary').first.click()
            response=read.value
            assert response.status==200 and 'no-store' in response.headers['cache-control']
            result=response.json()['result']
            assert result['asOf']==cut and len(result['rows'])==count and 'holdingWindow' not in result
            assert all(x['recordedAt']<=cut and x['canNotify'] is False and x['canTrade'] is False for x in result['rows'])
            expect(d).to_contain_text('已读 %s/%s'%(count,count))
            assert not d.locator('button:has-text("查看个股")').count()
            d.locator('summary').nth(1).click()
            return d.text_content()
        first=query('2026-12-23',t,1)
        assert '隔离原版' in first and '首次接收 2026-12-23 14:58:00' in first and '003025' in first
        assert all(x not in first for x in ('隔离迟入档','隔离迟接收','隔离盘后','隔离改关联','600000'))
        focus=d.get_by_label('全部范围')
        code=d.get_by_label('证券代码',exact=True)
        focus.select_option('申报持仓')
        status=d.locator('[role=status]').first
        selected=status.inner_text()
        if baseline:
            assert '匹配当前事件 0 条' in selected
        else:
            assert '没有同一时点的申报持仓快照' in selected and '匹配当前事件' not in selected
        expect(d).not_to_contain_text('隔离原版')
        focus.select_option('已关联证券')
        code.fill('600000')
        expect(status).to_contain_text('匹配当前事件 0 条')
        code.fill('003025')
        expect(d).to_contain_text('隔离原版')
        second=query('2026-12-24',t+86400000,5)
        assert all(x in second for x in ('隔离迟入档','隔离迟接收','隔离盘后','隔离改关联','600000'))
        assert '隔离原版' not in second
        code.fill('003025')
        expect(status).to_contain_text('匹配当前事件 3 条')
        expect(d).not_to_contain_text('隔离改关联')
        code.fill('600000')
        expect(status).to_contain_text('匹配当前事件 1 条')
        expect(d).to_contain_text('隔离改关联')
        expect(d).to_contain_text('首次接收 2026-12-23 14:58:00')
        expect(d).to_contain_text('本版接收 2026-12-23 16:00:01')
        revision=d.text_content()
        query('2026-12-19',t-4*86400000,0)
        saturday=d.locator('summary').first.inner_text()
        assert '15:00' in saturday
        if baseline:assert '收盘时' in saturday
        else:assert '收盘' not in saturday
        assert first==query('2026-12-23',t,1)
        assert not errors
        views.append(dict(width=width,currentEmpty=empty,saturday=saturday,held=selected,first=first,revision=revision,errors=errors))
        p.close()
    assert not events.read_text()
    return dict(local=True,fixture=True,physicalDevice=False,dispatch=0,baseline=baseline,views=views)
# The test server can listen locally, but has no outbound network path.
orig=subprocess.Popen
def launch(*args,**kw):
 if args and args[0]==['node','server.js']:
  block=kw['cwd']/'no-external.cjs'
  block.write_text("const net=require('node:net');net.Socket.prototype.connect=function(){throw Error('Isolated C19 test')}")
  kw['env']['NODE_OPTIONS']='--require='+str(block)
 return orig(*args,**kw)
subprocess.Popen=launch
if __name__=='__main__':main(verify)
