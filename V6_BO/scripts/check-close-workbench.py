"""Run the native editor and read-only market review against a disposable server."""
import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def launch(directory, quotes, observations, breadth, port, financial=False, *, intraday=False, integrated=False, measure_wash=False, restored=False, radar_input=False, research_preflight=False, issuer_read=False, current_issuer=False, background_archive=None, prior_history=None, restore_log=False):
    for name in ['public', 'src', 'config', 'scripts', 'strategies', 'server']:
        shutil.copytree(ROOT / name, directory / name)
    for source in [*ROOT.glob('*.js'), ROOT / 'package.json', ROOT / 'package-lock.json']:
        shutil.copy(source, directory)
    if quotes is not None:
        shutil.copytree(quotes / '.kline_cache', directory / '.kline_cache')
    if restored:
        # Do not create new credentials over a restored access registry.
        assert (directory/'access.json').is_file()  # configuration is optional on first boot
        password = None
    elif measure_wash:
        from verify_wash55 import seed_owner
        password = seed_owner(directory)
    else:
        salt, password = secrets.token_hex(16), secrets.token_hex(24)
        digest = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=32)
        (directory / 'access.json').write_text(json.dumps(dict(salt=salt, hash=digest.hex(), devices={})))
    env = {k: os.environ[k] for k in ('PATH', 'LANG', 'TZ', 'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY', 'NODE_USE_SYSTEM_CA', 'V6_CLOSE_HISTORY_DIR', 'V6_BACKGROUND_EVIDENCE_DIR') if k in os.environ}
    env.update(HOME=str(directory), HOST='127.0.0.1', PORT=str(port), QD_CLOUD='1',
               TZ='Asia/Shanghai', V6_ISOLATED_BOOT_SMOKE='1',
               V6_STOCK_OBSERVATIONS_DIR=str(directory / 'observations'),
               V6_ORDER_ACCOUNTS_DIR=str(directory / 'accounts'))
    if research_preflight:
        assert measure_wash and not (integrated or intraday or restored)
        env['V6_FACTOR_AGENT_CONFIG_FILE']=str(directory/'private-research'/'agent.json')
    if quotes is not None:
        env.update(V6_REVIEW_QUOTES_FILE=str(quotes / 'quotes.json'), V6_LOCAL_BREADTH_DIR=str(breadth))
        shutil.copytree(observations, directory / 'observations')
        if not integrated and os.environ.get('V6_LOCAL_PAPER_REPORT_ONCE')=='1':
            env['V6_LOCAL_PAPER_REPORT_ONCE']='1'
    else:
        for k in ('V6_BACKGROUND_EVIDENCE_DIR','V6_CLOSE_HISTORY_DIR'):
            env.pop(k,None)
        if intraday:
            env.pop('V6_ISOLATED_BOOT_SMOKE')
    if prior_history is not None:
        # Explicit opt-in only. No review quotes or breadth, and no overlays on
        # the main cache. The server checks prior date and quote before use.
        if not intraday or quotes is not None or integrated or background_archive is not None:
            raise ValueError('上个交易日日线仅用于独立盘中采集')
        history=Path(prior_history)
        env['V6_CLOSE_HISTORY_DIR']=str(history)
    if background_archive is not None:
        assert not intraday and not integrated and quotes is None
        env['V6_BACKGROUND_EVIDENCE_DIR']=str(background_archive.resolve(strict=True))
    if integrated:
        env.pop('V6_ISOLATED_BOOT_SMOKE',None)
        (directory/'access.json').unlink()
    if quotes is not None and os.environ.get('V6_REVIEW_POOL_FILE'):
        receipt = json.loads(Path(os.environ['V6_REVIEW_POOL_FILE']).read_text())
        report = receipt['result']
        assert receipt['ok'] is True and re.fullmatch(r'\d{4}-\d{2}-\d{2}', report['day'])
        archive = directory / 'data' / 'close-review-reports'
        archive.mkdir(parents=True, exist_ok=True)
        (archive / (report['day'] + '.json')).write_text(json.dumps(report))
    if financial:
        # Run only the original financial supplier in this disposable copy.
        subprocess.run(['node','-e',"""
          const fs=require('node:fs');
          require('./external_data').fetchFinancials().then(f=>{
            fs.writeFileSync('external_data.json',JSON.stringify({items:{financials:f},ok:{financials:true},fail:{}}),
              {flag:'wx',mode:0o600});
          });
        """], cwd=directory, env=env, check=True, timeout=25)
    if measure_wash:
        assert not integrated and not intraday and env['V6_ISOLATED_BOOT_SMOKE']=='1'
        # Count producer and notification calls in the disposable copy only.
        source=directory/'server.js'
        code=source.read_text()
        for signature, event in [('async function washTrendScan(opts = {}) {','scan'), ('function pushAll(text, force, opts) {','push')]:
            assert code.count(signature)==1
            code=code.replace(signature, signature+"require('node:fs').appendFileSync('wash-events', '"+event+";');")
        if restore_log:
            # The retired pairing flow no longer generates notices. Produce two
            # local-only receipts through the real writer in the disposable copy.
            assert not restored and directory.resolve()!=ROOT.resolve()
            assert not (directory/'pushlog.json').exists()
            code += "\npushLog('未发送','本机记录一');pushLog('未发送','本机记录二');\n"
        source.write_text(code)
    if current_issuer:
        assert measure_wash and not issuer_read and env['V6_ISOLATED_BOOT_SMOKE']=='1'
        env['V6_PUBLIC_ISSUER_READ']='1'
    if issuer_read:
        assert measure_wash and env['V6_ISOLATED_BOOT_SMOKE']=='1' and directory.resolve()!=ROOT.resolve()
        env['V6_PUBLIC_ISSUER_READ']='1'
        # Replay only the display session. Directory HTTP and every evidence
        # receipt use their actual clocks. No change to the running collector.
        marker='function marketDisplaySession(now=Date.now()) {'
        assert source.read_text().count(marker)==1
        source.write_text(source.read_text().replace(marker,marker+' now=1797768000000;'))
    if current_issuer:
        with (directory/'src/core/public-stock-financials.js').open('a') as stream:
            stream.write("""
module.exports.fetchIssuerPeriod=(code,opts)=>{
 require('node:fs').appendFileSync('period-reads',code+'\\n');
 return fetchIssuerPeriod(code,opts).catch(e=>{require("node:fs").appendFileSync("period-reads",String(e.code||e.name));throw e;});
};
""")
    if issuer_read or current_issuer:
        # Count real public adapter entries only. No quote, source or clock substitution.
        with (directory/'src/research/issuer-public-facts.js').open('a') as stream:
            stream.write("""
module.exports.fetchIssuerFacts=(code,opts)=>{
 require('node:fs').appendFileSync('issuer-reads',code+'\\n');
 return fetchIssuerFacts(code,opts);
};
""")
    if radar_input:
        # Only the temporary copy accepts this one original public receipt.
        # Do not recommit, ingest prices, reset receipt clocks or restart a collector.
        assert measure_wash and env['V6_ISOLATED_BOOT_SMOKE']=='1' and directory.resolve()!=ROOT.resolve()
        with (directory/'server.js').open('a') as stream:
            stream.write("""
const readRadarBatch=setInterval(()=>{
 if(!fs.existsSync('radar-input.json'))return;
 clearInterval(readRadarBatch);
 const x=JSON.parse(fs.readFileSync('radar-input.json','utf8')),age=Date.now()-x.at;
 if(x.snapshotVersion!==require('./src/server/market-snapshot-runtime').snapshotVersionOf(x)||
   !Number.isSafeInteger(x.at)||age<=15000||age>600000||x.rows.some(r=>r.quoteAt>x.at||r.receivedAt>x.at))return;
 observePublicRadarQuotes(x.rows,'all-market-publication',{receivedAt:x.at,snapshotVersion:x.snapshotVersion});
},100);
""")
    process = subprocess.Popen(['node', 'server.js'], cwd=directory, env=env,
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return process, password


def check_scan(page, base, day, quotes):
    # Exercise both public UI entry points with a private, cold data directory.
    # Use only visible figures and identifiers, never store credentials or account responses.
    panel = page.locator('#outPools details').filter(has_text='收盘复算')
    panel.wait_for(state='attached')
    rows = panel.locator('p').all_text_contents()
    scored = [line for line in rows if '已知项原始分' in line]
    assert scored and all(any(line.startswith(q['code']+' · ') for q in quotes) for line in scored)
    page.goto(base + '/nova/index.html#/lab/strategies')
    for line in scored:
        page.get_by_text(line, exact=True).first.wait_for(state='attached')
    page.goto(base + '/nova/muse-live.html')
    page.locator('#outMarket').filter(has_text=day).wait_for(state='attached')
    return dict(day=day, sample=len(quotes), components=scored)


def verify(browser, base, password, quotes, breadth, scan=False, delta=False, business=False, pools=False, financial=False, links=False, access_ui=False, workload=False, scratch=None, book=False, book_risk=False, observe=False, devices=False, preferences=False, read_roles=False, receiver=False, archive=False, indices=False, cache_chain=False, paging=False):
    page = browser.new_page(service_workers='block')
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    if devices:
        url=base+'/api/lock/devices'
        visitor=browser.new_page(service_workers='block')
        def identify(client):
            client.goto(base+'/nova/client.js')
            return client.evaluate("async()=> (await import('/nova/client.js')).deviceId()")
        edit_id, view_id=identify(page),identify(visitor)
        assert edit_id!=view_id
        login=page.request.post(base+'/api/lock/unlock',data=dict(password=password,role='edit',fp=edit_id,name='编辑设备'))
        token=login.json()['token']
        headers={'Origin':base,'Authorization':'Bearer '+token}
        viewer=secrets.token_hex(18)
        assert page.request.post(base+'/api/lock/setup',headers=headers,
                data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
        pending=visitor.request.post(base+'/api/lock/unlock',data=dict(role='view',password=viewer,fp=view_id,name='只读设备')).json()
        assert pending['pending']
        assert page.request.post(base+'/api/lock/pending-approve',headers=headers,data=dict(req=pending['req'],allow=True)).json()['ok']
        visitor_token=visitor.request.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token']
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        with page.expect_response(lambda r:r.url==url and r.request.method=='GET') as read:
            page.goto(base+'/nova/index.html#/settings/devices')
        data=read.value.json()
        assert 'no-store' in read.value.headers['cache-control'] and data['ok']
        items={r['role']:r for r in data['items']}
        assert len(data['items'])==2 and items.keys()=={'edit','view'}
        ids={r['id'] for r in items.values()}
        assert len(ids)==2
        limit=data['viewIdleHours']
        assert limit>0
        main=page.locator('.fy-main')
        for role,r in items.items():
            assert r['ts']>0 and r['ts']<=time.time()*1000 and r['id']
            row=main.locator('tr').filter(has_text=r['id']).first
            expect(row).to_contain_text('编辑' if role=='edit' else '只读')
            expect(row).to_contain_text('不适用' if role=='edit' else f'约 {limit} 小时')
        assert items['view']['ts']<=data['idleAsOf']<=time.time()*1000
        assert items['view']['idleLeftHours']==limit and 'idleLeftHours' not in items['edit']
        receipt=page.evaluate("""async ([path,code])=>{
          const {createClient}=await import('/nova/client.js');
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const {api}=createClient();
          const {cards}=await readCardEvidence({api,code,role:'edit',onlyPaths:[path],signal:new AbortController().signal});
          const c=cards.find(c=>c.cardId==='C15');
          return {routes:{[path]:c.routes.find(r=>r.path===path).reason},
            fields:c.fields.filter(f=>f.route===path).map(f=>[c.cardId,path,f.field,f.state])};
        }""",[url[len(base):],quotes[0]["code"]])
        for auth in ({'Origin':base},{'Origin':base,'Authorization':'Bearer '+visitor_token}):
            for method in ['GET','POST']:
                d=visitor.request.fetch(url,method=method,headers=auth,data=dict(action='prune',days=30) if method=='POST' else None).json()
                assert d.get('ok') is not True and not {'items','groups','removed'}.intersection(d)
        assert not page.request.post(url,headers=headers,data=dict(action='invalid')).json()['ok']
        for _ in range(2):
            main.get_by_role('button',name='清理30天未活跃授权').click()
            with page.expect_response(lambda r:r.url==url and r.request.method=='POST') as write:
                page.get_by_role('alertdialog').get_by_role('button',name='确认执行').click()
            result=write.value.json()
            assert result['ok'] and result['removed']==0
            expect(page.get_by_text('本次清理 0 条设备授权',exact=True).last).to_be_visible()
            assert {r['id'] for r in page.request.get(url,headers=headers).json()['items']}==ids
        assert not errors,errors
        return dict(**receipt,day=quotes[0]['tradeDate'],elapsedMs=data['idleAsOf']-items['view']['ts'],roles=sorted(items),viewIdleHours=limit,remaining=items['view']['idleLeftHours'],
                    denied=['anonymous','viewer','invalid-action'],pruned=[0,0],retained=2)
    login = page.request.post(base + '/api/lock/unlock',
                              data=dict(password=password, role='edit', fp='FAYO_QA_CLOSE'))
    token = login.json()['token']
    page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(token) +
                         ");localStorage.setItem('qd_role','edit')")
    if cache_chain:
        from verify_cache_chain import check
        report=check(page,base,password,token,scratch)
        assert not errors,errors
        return report
    if archive:
        from verify_workspace_archive import check
        report=check(page,base,password,token)
        assert not errors,errors
        return report
    if receiver:
        url=base+'/api/opportunity-radar/receiver'
        edit={'Origin':base,'Authorization':'Bearer '+token}
        viewer=secrets.token_hex(18)
        assert page.request.post(base+'/api/lock/setup',headers=edit,
            data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
        pending=page.request.post(base+'/api/lock/unlock',data=dict(role='view',password=viewer,fp='FAYO_QA_RECEIVER')).json()
        assert page.request.post(base+'/api/lock/pending-approve',headers=edit,data=dict(req=pending['req'],allow=True)).json()['ok']
        visitor=page.request.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token']
        view={'Origin':base,'Authorization':'Bearer '+visitor}
        def read(auth):
            result=page.request.get(url,headers=auth).json()
            assert result['ok']
            return result['result']['receiver']
        def write(auth,**payload):
            return page.request.post(url,headers=auth,data=payload)
        for method in ('GET','POST'):
            denied=page.request.fetch(url,method=method,headers={'Origin':base},
                data=dict(action='preferences',revision=0,focus=[]) if method=='POST' else None).json()
            assert denied.get('locked') and 'result' not in denied
        day=quotes[0]['tradeDate']
        assert page.request.get(url+'?day='+day+'&day='+day,headers=view).status==400
        assert read(edit)==read(view) and read(edit)['revision']==0
        receipts=[]
        for role,auth,width,priority,stock in [('edit',edit,390,2,'600519'),('view',view,1440,1,'002077')]:
            old=read(auth)
            for bad in [{},{'preferences':{}},{'preferences':{'minimumPriority':4}},{'focus':['bad']}]:
                assert write(auth,action='preferences',revision=old['revision'],**bad).status==400
            assert read(auth)==old
            saved=write(auth,action='preferences',revision=old['revision'],focus=[stock]).json()
            assert saved['ok'] and saved['result']['receiver']['focus']==[stock]
            other=edit if auth==view else view
            previous=read(other)
            client=browser.new_page(service_workers='block',viewport=dict(width=width,height=950))
            client.on('pageerror',lambda exc:errors.append(str(exc)))
            client.add_init_script("localStorage.setItem('qd_device',"+json.dumps(auth['Authorization'][7:])+
                ");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            client.goto(base+'/nova/index.html#/opportunities/intraday')
            panel=client.locator('[data-opportunity-radar]').first
            level=panel.get_by_label('机会提醒级别',exact=True)
            panel.get_by_text('提醒方式',exact=True).first.click(timeout=10000)
            level.select_option(str(priority),timeout=6000)
            with client.expect_response(lambda r:r.url==url and r.request.method=='POST',timeout=10000) as resp:
                panel.get_by_role('button',name='保存机会提醒').click()
            data=resp.value.json()
            assert data['ok'],data.get('error')
            rec=data['result']['receiver']
            assert rec['status']=='available' and rec['revision']==old['revision']+2
            assert rec['focus']==[stock] and rec['preferences']['minimumPriority']==priority
            expect(panel).to_contain_text('已保存并读取权威接收状态。')
            assert write(auth,action='preferences',revision=old['revision'],focus=[]).status==409
            assert read(auth)==rec and read(other)==dict(previous,revision=rec['revision'])
            client.reload()
            expect(level).to_have_value(str(priority),timeout=10000)
            client.close()
            receipts.append(dict(role=role,width=width,revision=rec['revision'],priority=priority,focus=rec['focus'],status=rec['status']))
        assert not errors,errors
        return dict(receipts=receipts,isolated=True,readback=True,denied=['anonymous','invalid','duplicate-day','stale'])
    if read_roles:
        from verify_read_roles import check
        return check(page,base,password,token,quotes)
    if preferences:
        url=base+'/api/config'
        headers={'Origin':base,'Authorization':'Bearer '+token}
        viewer=secrets.token_hex(18)
        assert page.request.post(base+'/api/lock/setup',headers=headers,
            data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
        pending=page.request.post(base+'/api/lock/unlock',data=dict(role='view',password=viewer,fp='FAYO_QA_CONFIG')).json()
        assert page.request.post(base+'/api/lock/pending-approve',headers=headers,data=dict(req=pending['req'],allow=True)).json()['ok']
        visitor=page.request.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token']
        def read():
            data=page.request.get(url,headers=headers).json()
            assert data['ok'] and data['writable']
            return data
        keys=['revision','writable','investmentAssistant','cfgSet','cfgRange']
        initial=read()
        def projection(data):
            return {k:data[k] for k in keys}
        for auth in ({'Origin':base},{'Origin':base,'Authorization':'Bearer '+visitor}):
            for method in ['GET','POST']:
                d=page.request.fetch(url,method=method,headers=auth,data=dict(expectedRevision=initial['revision'],probThreshold=.71) if method=='POST' else None).json()
                assert d.get('ok') is not True and not set(keys).intersection(d)
        assert not page.request.post(url,headers=headers,data=dict(expectedRevision=initial['revision'],probThreshold=82,auctionPreview=False)).json()['ok']
        assert projection(read())==projection(initial)
        receipts=[]
        for path,title,width in [('settings/preferences','自动化偏好',390),('settings/channels','邮件路由',1440),('inbox/assistant','助理订阅设置',960)]:
            before=read()
            page.set_viewport_size(dict(width=width,height=960))
            page.goto(base+'/nova/index.html#/'+path)
            form=page.locator('form[data-setting-form]').filter(has_text=title)
            expect(form).to_be_visible(timeout=12000)
            if width==390:
                switch=form.locator('input[name=auctionPreview]')
                assert switch.is_checked()==before['cfgSet']['auctionPreview']['value']
                switch.set_checked(not switch.is_checked())
                form.locator('[name=probThreshold]').fill('0.71')
            elif width==1440:
                secret=secrets.token_hex(16)
                for key,v in dict(user='sender@example.invalid',to='recipient@example.invalid',authCode=secret,password=password).items():
                    form.locator(f'input[name="{key}"]').fill(v)
            else:
                flag=form.get_by_label('周末研究总结偏好',exact=True)
                original=flag.is_checked()
                assert original==before['investmentAssistant']['schedule']['weekendSummary']
                flag.set_checked(not original)
            form.get_by_role('button',name='保存',exact=True).click()
            with page.expect_response(lambda r:r.url==url and r.request.method=='POST') as resp:
                form.get_by_role('button',name='确认保存',exact=True).click()
            result=resp.value.json()
            assert result.get('ok') and result['revision']==before['revision']+1, (resp.value.status,result.get('error'))
            current=read()
            assert projection(result)==projection(current)
            if width==390:
                assert result['cfgSet']['auctionPreview']['value']!=before['cfgSet']['auctionPreview']['value']
                assert result['cfgRange']['probThreshold']['cur']==.71
            elif width==1440:
                assert result['mailReady'] and current['mailReady']
                for doc in [result,current]:
                    assert not any(v in json.dumps(doc) for v in [secret,password,'@example.invalid'])
                assert all(current[k]==before[k] for k in keys[1:])
            else:
                assert result['investmentAssistant']['schedule']['weekendSummary']!=original
                assert result['cfgSet']['auctionPreview']==before['cfgSet']['auctionPreview']
                assert result['cfgRange']['probThreshold']==before['cfgRange']['probThreshold']
                for group in ['cfgRange','cfgSet']:
                    for key,value in before[group].items():
                        if result[group][key]!=value:
                            assert key in ['quietStart','quietEnd','pushDailyMsgs','pushCooldownMin'], key
                            assert result[group][key].get('using')==value.get('using')
            expect(page.get_by_text(('自动化偏好' if width==390 else '邮件路由' if width==1440 else '投资助理设置')+'已保存并读回。',exact=True).last).to_be_visible()
            page.reload()
            expect(form).to_be_visible()
            if width==390:
                assert switch.is_checked()==result['cfgSet']['auctionPreview']['value']
                assert float(form.locator('[name=probThreshold]').input_value())==.71
            elif width==1440:
                expect(form).to_contain_text('已配置邮件通道')
                assert not form.locator('[name=authCode]').input_value()
            else:
                assert flag.is_checked()!=original
            conflict=page.request.post(url,headers=headers,data=dict(expectedRevision=before['revision'],probThreshold=.62))
            assert conflict.status==409 and projection(read())==projection(current)
            receipts.append(dict(path=path,revision=result['revision'],fields=keys,readBack=True,staleDenied=True))
        assert not errors,errors
        return dict(receipts=receipts,denied=['anonymous','viewer','out-of-range'],unchanged=True)
    if observe:
        url=base+'/api/research/strategy36/observe'
        headers={'Authorization':'Bearer '+token,'Origin':base}
        viewer=secrets.token_hex(18)
        assert page.request.post(base+'/api/lock/setup',headers=headers,
            data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
        pending=page.request.post(base+'/api/lock/unlock',data=dict(
            role='view',fp='FAYO_QA_STRATEGY',password=viewer,name='研究只读核验')).json()
        assert page.request.post(base+'/api/lock/pending-approve',headers=headers,
                                 data=dict(req=pending['req'],allow=True)).json()['ok']
        view=page.request.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token']
        symbol='002077'
        for auth in [{},{'Authorization':'Bearer '+view}]:
            denied=page.request.post(url,headers=dict(auth,Origin=base),data=dict(symbol=symbol))
            assert (denied.status==403 or denied.json().get('locked')) and 'result' not in denied.json()
        assert page.request.get(url,headers=headers).status==405
        assert page.request.post(url,headers=headers,data=dict(symbol=symbol,config={'bad':{}})).status==422
        page.goto(base+'/nova/index.html#/lab/strategies')
        bench=page.locator('.fy-signal-research-bench').filter(has_text='战法实验台').first
        page.set_default_timeout(65000)
        bench.locator('[data-research-state]:not([data-research-state=idle]):not([data-research-state=loading])').wait_for()
        bench.locator('input[type=text]').first.fill(symbol)
        with page.expect_response(lambda r:r.url==url and r.request.method=='POST') as resp:
            bench.get_by_role('button',name='采集并检验所选股票').click()
        packet=resp.value.json()
        assert packet.get('ok'), (resp.value.status,packet.get('error'))
        result=packet['result']
        assert result.get('stock'), (result.get('status'),result.get('history',{}).get('errors'))
        rules=result['research36']
        assert rules['code']==symbol and result['asOf']==rules['asOf'] and rules['canTrade'] is False
        assert result['workspace']['status']=='saved'
        assert len({e['id'] for e in rules['evaluations']})==36
        assert any(e['status']=='research_candidate' for e in rules['evaluations'])
        expect(bench).to_contain_text('战法研究 · '+symbol,timeout=10000)
        rendered=bench.locator('.fy-signal-research-output').inner_text()
        for row in rules['evaluations']:
            assert row['name'] in rendered,row['id']
        assert not errors,errors
        return dict(symbol=symbol,provider=result['stock']['provider'],asOf=rules['asOf'],
                    day=result['stock']['bars'][-1]['date'],workspace=result['workspace']['status'],
                    ready=True,denied=['viewer','anonymous','method','invalid-config'],
                    inputHash=rules['inputHash'],configHash=rules['configHash'],canTrade=False,
                    rules=[dict(id=e['id'],name=e['name'],state=e['status'],checks=[
                        dict(field=c['field'],unit=c['unit'],value=c['value'],passed=c['pass'],
                             missing=c['missing'],evidence=c['evidence']) for c in e['checks']])
                           for e in rules['evaluations']])
    if book or book_risk:
        # launch() owns this temporary server and copies no account, channel or upstream settings.
        assert base.startswith('http://127.0.0.1:') and scratch != ROOT and not (scratch/'holdings.json').exists()
        headers={'Authorization':'Bearer '+token,'Origin':base}
        api=base+'/api/holdings'
        page.set_default_timeout(9000)
        items=quotes[:3]
        page.set_viewport_size(dict(width=390,height=880))
        page.goto(base+'/nova/index.html#/assets/holdings')
        path=scratch/'holdings.json'
        def saved():
            return json.loads(path.read_text())
        def btn(name):
            return page.get_by_role('button',name=name,exact=True).first
        def write(label, act):
            with page.expect_response(lambda r:r.url==api and r.request.method=='POST') as response:
                btn(label).click()
            ack=response.value
            assert ack.request.post_data_json['action']==act and ack.json()['ok'], (act,ack.json().get('error'))
            if act=='mute':
                assert ack.json()['muted'] is True
            return saved()
        def add(q):
            btn('记录持仓').click()
            form=page.locator('form').filter(has_text='记录一笔持仓')
            for field,value in [('code',q['code']),('name',q['name']),('cost',q['price']),('shares',100)]:
                form.locator('[name='+field+']').fill(str(value))
            data=write('加入资产簿','add')
            expect(form).to_have_count(0)
            assert any(x['code']==q['code'] and x['cost']==q['price'] for x in data['items'])
        if book_risk:
            page.set_viewport_size(dict(width=1440,height=960))
            viewer = secrets.token_hex(18)
            assert page.request.post(base+'/api/lock/setup',headers=headers,
                data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
            pending=page.request.post(base+'/api/lock/unlock',data=dict(
                role='view',fp='FAYO_QA_BOOK',password=viewer,name='资产只读核验')).json()
            assert pending['pending']
            assert page.request.post(base+'/api/lock/pending-approve',headers=headers,
                                     data=dict(req=pending['req'],allow=True)).json()['ok']
            view=page.request.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token']
            add(items[0])
            original=path.read_bytes()
            denied=[]
            for role,auth in [('anonymous',{}),('viewer',{'Authorization':'Bearer '+view})]:
                for suffix,body in [('?view=declared',None),('/ops',None),('',dict(action='capital',capital=1)),
                                    ('/restore',dict(file='invalid'))]:
                    reply=page.request.fetch(api+suffix,method='GET' if body is None else 'POST',
                        headers=dict(auth,Origin=base),data=body)
                    response=reply.json()
                    assert response.get('ok') is not True and not {'items','ops','snapshots'}.intersection(response)
                    assert response.get('hidden') or response.get('locked') or reply.status in [401,403]
                    denied.append([role,suffix])
            for invalid in [dict(action='update',code=items[0]['code'],data=dict(shares='100bad')),
                            dict(action='cfg',cfg=dict(maxPosPct=101))]:
                assert not page.request.post(api,headers=headers,data=invalid).json()['ok']
            assert path.read_bytes()==original
            page.goto(base+'/nova/index.html#/assets/risk')
            risk=page.locator('#fy-manual-risk-original')
            risk.locator('summary').first.click()
            capital=risk.locator('input[name=capital]')
            capital.fill('10000')
            assert write('保存边界','capital')['capital']==10000
            expect(risk.locator('input[name=capital]')).to_have_value('10000')
            risk.locator('[name=maxPosPct]').fill('75')
            updated=write('保存边界','cfg')
            assert updated['maxPosPct']==75 and updated['capital']==10000
            page.goto(base+'/nova/index.html#/assets/holdings')
            page.locator('[data-holdings-maintenance] summary').first.click()
            btn('清空资产簿').click()
            btn('取消').click()
            assert saved()==updated
            btn('清空资产簿').click()
            cleared=write('确认执行','clear')
            assert cleared==dict(updated,items=[])
            log=page.request.get(api+'/ops',headers=headers).json()
            assert [r['act'] for r in log['ops']]==['add','capital','cfg','clear']
            assert log['snapshots'][0]['count']==1
            assert not errors, errors
            journal=scratch/'.holdings_ops.json'
            intact=journal.read_bytes()
            try:
                journal.write_bytes(b'{')
                assert not page.request.get(api+'/ops',headers=headers).json()['ok']
                assert not page.request.post(api,headers=headers,data=dict(action='capital',capital=1)).json()['ok']
                assert saved()==cleared and journal.read_bytes()==b'{'
            finally:
                journal.write_bytes(intact)
            assert page.request.get(api+'/ops',headers=headers).json()['ops']==log['ops']
            return dict(scope='temporary-declaration-only',recovered=True,denied=denied,invalidPreserved=True,cancelled=True,
                        settingsPreserved=True,actions=[r['act'] for r in log['ops']],backupCount=1)
        add(items[0])
        btn('编辑').click()
        page.locator('form').filter(has_text='调整持仓').locator('[name=shares]').fill('200')
        assert write('保存调整','update')['items'][0]['shares']==200
        expect(btn('保存调整')).to_have_count(0)
        assert write('暂停提醒','mute')['items'][0]['mute']
        expect(btn('恢复提醒')).to_be_visible()
        assert write('锁定仓位','setlocked')['items'][0]['locked']
        expect(btn('解除锁定')).to_be_visible()
        btn('锁定一笔仓位').click()
        quick=page.locator('form').filter(has_text='快速锁仓')
        quick.locator('[name=code]').fill(items[0]['code'])
        quick.locator('[name=shares]').fill('300')
        locked=write('确认锁仓','lock')['items'][0]
        assert locked['shares']==300 and locked['cost']==items[0]['price']
        page.reload()
        for q in items[1:]:
            add(q)
        btn('移除').click()
        btn('取消').click()
        assert len(saved()['items'])==3
        btn('移除').click()
        assert len(write('确认执行','remove')['items'])==2
        checks=page.locator('.fy-signal-declared-book .fy-item-head input[type=checkbox]')
        expect(checks).to_have_count(2)
        for i in range(2):
            checks.nth(i).check()
        btn('移除所选').click()
        assert not write('确认执行','removeMany')['items']
        page.goto(base+'/nova/index.html#/assets/history')
        expect(page.get_by_text('3 → 2 条',exact=True).first).to_be_visible()
        expect(page.get_by_text('2 → 0 条',exact=True).first).to_be_visible()
        archive=page.request.get(api+'/ops',headers=headers).json()
        event=archive['ops'][-1]
        assert event['act']=='removeMany' and len(event['removed'])==2
        snap=event['snapshot']
        page.locator('article').filter(has_text=snap).get_by_role('button',name='恢复这一份').click()
        with page.expect_response(lambda r:r.url==api+'/restore') as restore:
            btn('确认执行').click()
        assert restore.value.json()['count']==2
        assert sorted(x['code'] for x in saved()['items'])==sorted(event['removed'])
        assert not errors, errors
        return dict(scope='temporary-declaration-only',brokerVerified=False,canTrade=False,
                    inputs=[dict(code=q['code'],cost=q['price'],quoteAt=q['quoteAt']) for q in items],
                    actions=[e['act'] for e in archive['ops']],muted=True,restored=2,cancelled=True)
    if workload:
        route = '/api/research/stock-observation-status'
        url = base+route+'?view=workload'
        headers = {'Authorization':'Bearer '+token,'Origin':base}
        viewer = secrets.token_hex(18)
        assert page.request.post(base+'/api/lock/setup',headers=headers,
            data=dict(role='view',password=viewer,currentPassword=password)).json()['ok']
        pending = page.request.post(base+'/api/lock/unlock',data=dict(
            role='view',fp='FAYO_QA_REVIEW_WORKLOAD',password=viewer,name='队列只读核验')).json()
        assert pending['pending']
        assert page.request.post(base+'/api/lock/pending-approve',headers=headers,
                                 data=dict(req=pending['req'],allow=True)).json()['ok']
        view = page.request.get(base+'/api/lock/pending-status?req='+pending['req']).json()['token']
        for auth in [{},{'Authorization':'Bearer '+view}]:
            response=page.request.get(url,headers=auth)
            denied=response.json()
            assert (response.status==403 or denied.get('locked')) and 'followups' not in denied
        wrong=page.request.post(url,headers=headers,data={})
        assert wrong.status==405 and 'followups' not in wrong.json()
        page.goto(base+'/nova/index.html#/lab/sources')
        page.set_default_timeout(10000)
        with page.expect_response(lambda r:r.url==url) as read:
            page.get_by_role('button',name='核对队列计数').click()
        receipt = read.value.json()
        assert receipt.get('ok') and receipt['followups']['total']>0, receipt.get('error')
        expect(page.get_by_text('复访待办 '+str(receipt['followups']['pending']),exact=False)).to_be_visible()
        raw = page.request.get(base+route,headers=headers).json()
        assert raw['queue']['triggerStatus']=='unverified'
        for key in ['pending','completed','due','total']:
            assert raw['researchFollowups']['counts'][key]==receipt['followups'][key]
        result=page.evaluate("""async path=>{
          const {createClient}=await import('/nova/client.js');
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const {extractFN080}=await import('/nova/muse-p1a-closeout.mjs');
          const {api}=createClient();
          const {cards}=await readCardEvidence({api,code:'002077',role:'edit',onlyPaths:[path],signal:new AbortController().signal});
          return {routes:cards.flatMap(c=>c.routes.filter(r=>r.path===path).map(r=>r.reason)),
                  state:extractFN080(await api(path+'?view=workload')).state};
        }""",route)
        assert result['state']=='ready' and result['routes'] and set(result['routes'])=={'已读取'},result
        archive=scratch/'data'/'stock-research-followups'/'intents'
        before={f:f.read_bytes() for f in archive.glob('*.json')}
        sample=next(iter(before))
        try:
            sample.write_bytes(b'{}')
            broken=page.request.get(url,headers=headers)
            assert broken.status==503 and 'followups' not in broken.json()
        finally:
            sample.write_bytes(before[sample])
        restored=page.request.get(url,headers=headers).json()
        assert restored['followups']==receipt['followups']
        assert before=={f:f.read_bytes() for f in archive.glob('*.json')}
        assert not errors,errors
        return dict(path=route,recovered=True,receipt=receipt,diagnostics=result,visible=True,denied=['anonymous','viewer','POST'])
    if access_ui:
        headers = {'Authorization':'Bearer '+token,'Origin':base}
        viewer = secrets.token_hex(18)
        setup = page.request.post(base+'/api/lock/setup',headers=headers,
                                  data=dict(role='view',password=viewer,currentPassword=password)).json()
        assert setup['ok']
        evidence = []
        boundaries = []
        for width, allow in [(390, True), (1440, False)]:
            page.set_viewport_size(dict(width=width,height=900))
            label = '只读访问核验'+str(width)
            pending = page.request.post(base+'/api/lock/unlock',data=dict(
                role='view',fp='FAYO_QA_REVIEW_'+str(width),password=viewer,name=label)).json()
            assert pending['pending']
            page.goto(base+'/nova/index.html#/settings/devices')
            main = page.locator('.fy-main')
            with page.expect_response(lambda r: '/api/lock/pending-list' in r.url and r.request.method=='POST') as read:
                main.get_by_role('button',name='读取访问申请',exact=True).click()
            items = read.value.json()
            assert items['stats']['pending'] == len(items['list']) == 1
            row = items['list'][0]
            assert pending['req'] == row['req'] and label in row['name'] and 0 < row['ts'] <= time.time()*1000
            card = main.locator('article').filter(has_text=label)
            card.get_by_role('button',name='允许' if allow else '拒绝',exact=True).click()
            dialog = page.get_by_role('alertdialog')
            expect(dialog).to_contain_text(row['name'])
            with page.expect_response(lambda r: '/api/lock/pending-approve' in r.url) as write:
                with page.expect_response(lambda r: '/api/lock/pending-list' in r.url and r.request.method=='POST') as readback:
                    dialog.get_by_role('button',name='确认执行').click()
            response = write.value.json()
            decided = 'allowed' if allow else 'denied'
            assert response['ok'] and response['name']==row['name'] and response['state']==decided
            after = readback.value.json()
            assert after['stats']['pending']==0 and after['list']==[] and after['recent'][0]['state']==decided
            expect(main.get_by_text('没有待处理的访问申请',exact=False).first).to_be_visible()
            applicant = page.request.get(base+'/api/lock/pending-status?req='+pending['req']).json()
            assert applicant['state']==decided and bool(applicant.get('token'))==allow
            if allow:
                for route, query, body in [
                    ('fast-stock-moves/watch', '',dict(code=quotes[0]['code'],enabled=True)),
                    ('research/evidence-workbench','?mode=templates',
                     dict(action='save-template',raw='精选评分前5且股价低于20元',
                          requestId=secrets.token_hex(16),expectedRevision=0))
                ]:
                    url = base+'/api/'+route
                    def read_private():
                        data = page.request.get(url+query,headers=headers).json()
                        assert data['ok']
                        return data['items'] if 'items' in data else data['result']['templates']
                    assert read_private() == []
                    for role, auth in [('anonymous',{'Origin':base}),('view',{'Origin':base,
                            'Authorization':'Bearer '+applicant['token']})]:
                        for method in ('GET','POST'):
                            response = page.request.fetch(url+(query if method=='GET' else ''),method=method,
                                headers=auth,data=body if method=='POST' else None)
                            denied = response.json()
                            assert denied.get('ok') is not True and not {'result','items'}.intersection(denied)
                            assert response.status==403 or denied.get('locked') is True
                            boundaries.append([route,role,method,'denied'])
                    assert read_private() == []
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            evidence.append(dict(width=width,decision=decided,pendingBefore=1,pendingAfter=0,
                                 applicantConfirmed=True,identityMatched=True))
        assert not errors, errors
        return dict(card='C15',actions=evidence,accessChecks=boundaries)
    meta = None
    if os.environ.get('V6_CLOSE_HISTORY_DIR'):
        for _ in range(120):
            state = page.request.get(base + '/api/state', headers={'Authorization': 'Bearer ' + token}).json()
            meta = state.get('closeScan')
            if meta:
                break
            time.sleep(.5)
        assert meta, 'No verified historical scan'
    page.goto(base + '/nova/muse-live.html')
    day = quotes[0]['tradeDate']
    if paging:
        from verify_scan_paging import check
        return check(browser,page,base,password,token,meta)
    if indices:
        from verify_index_radar import check
        report=page.evaluate('''async()=>{
          const {createClient}=await import('/nova/client.js');
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const {api}=createClient();
          const {date,cards}=await readCardEvidence({api,role:'edit',code:'600519',
            onlyPaths:['/api/state','/api/reference-indexes'],signal:new AbortController().signal});
          const last=await api('/api/state',{method:'GET'}); const d=last.reviewDashboard||{};
          return {date,snapshotId:d.snapshotId,rows:d.indices,clock:d.indexObservedAt,
            cards:cards.filter(c=>['C01','C02','C17','C38'].includes(c.cardId)).map(c=>({
              card:c.cardId,fields:c.fields.filter(f=>f.field==='dashboard.indices[]'),
              facts:c.facts.filter(f=>f.includes('腾讯收盘参考')),routes:c.routes.filter(r=>r.path==='/api/state')}))};
        }''')
        assert len(report['rows'])==len(report['cards'])==4
        assert all(len(c['facts'])==4 and c['fields']==[dict(route='/api/state',field='dashboard.indices[]',state='ok')]
                   for c in report['cards'])
        report['radar']=check(browser,page,base,password,token)
        assert not errors,errors
        return report
    totals = json.loads((breadth / (day + '.json')).read_text())['summary']
    coverage = str(totals['observed']) + '/' + str(totals['universeSize'])
    page.locator('#outMarket').filter(has_text=coverage).wait_for(state='attached')
    if financial:
        result = page.evaluate("""async code=>{
          const {createClient}=await import('/nova/client.js');
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const {api}=createClient(),path='/api/diag',fields=[],routes={},observed={};
          let receipt;
          const read=async (...args)=>{
            const d=await api(...args);
            if(args[0]===path)receipt=d.financial;
            return d;
          };
          const {cards}=await readCardEvidence({api:read,code,role:'edit',onlyPaths:[path],signal:new AbortController().signal});
          for(const c of cards){
            for(const r of c.routes)if(r.path===path)routes[path]=r.reason;
            for(const f of c.fields)if(f.route===path)fields.push([c.cardId,f.route,f.field,f.state]);
            observed[c.cardId]=c.facts.find(t=>t.startsWith('东方财富财报'));
          }
          if(!receipt?.season||!receipt.total||!['C01','C12'].every(k=>observed[k]?.includes(receipt.season)))
            throw Error('financial readback failed '+JSON.stringify({observed,receipt,routes}));
          return {routes,fields,receipt,observed};
        }""",quotes[0]['code'])
        assert not errors, errors
        return dict(day=day,**result)
    if pools:
        assert meta and meta['day'] == day
        headers = {'Authorization':'Bearer '+token, 'Origin':base}
        def post(route, data):
            response = page.request.post(base+'/api/'+route, headers=headers, data=data).json()
            assert response.get('ok') is True, (route, response.get('error'))
            return response
        config = page.request.get(base+'/api/config', headers=headers).json()
        assert config['writable'] and config['favoriteWorkspaces'] == []
        saved = post('config', dict(expectedRevision=config['revision'],favoriteWorkspaces=['strategy']))
        assert saved['revision'] == config['revision']+1 and saved['favoriteWorkspaces'] == ['strategy']
        viewer = secrets.token_hex(18)
        post('lock/setup', dict(currentPassword=password,password=viewer,role='view'))
        pending = post('lock/unlock', dict(password=viewer,role='view',fp='FAYO_QA_VIEW'))
        assert pending['pending']
        def list_pending():
            listing = post('lock/pending-list', {})
            assert len(listing['list']) == listing['stats']['pending']
            for row in listing['list']:
                assert row['name'] and row['req'] and 0 < row['ts'] <= time.time()*1000
            return listing

        def approve(req, allow):
            return page.request.post(base+'/api/lock/pending-approve', headers=headers,
                                     data=dict(req=req, allow=allow)).json()

        def poll(req):
            return page.request.get(base+'/api/lock/pending-status?req='+req).json()

        before = list_pending()
        assert len(before['list']) == 1 and before['list'][0]['req'] == pending['req']
        assert approve(pending['req'], 'allow')['ok'] is False
        assert list_pending()['list'] == before['list']
        approved = approve(pending['req'], True)
        assert approved['state'] == 'allowed' and approved['name'] == before['list'][0]['name']
        assert approve(pending['req'], False)['ok'] is False
        assert list_pending()['recent'][0]['state'] == 'allowed'
        status = poll(pending['req'])
        assert status['role'] == 'view' and poll(pending['req'])['state'] == 'gone'
        other = post('lock/unlock',dict(password=viewer,role='view',fp='FAYO_QA_SECOND'))
        rows = list_pending()['list']
        assert len(rows)==1 and rows[0]['req']==other['req']
        for bearer in ('',status['token']):
            for route, body in [('pending-list',{}), ('pending-approve',dict(req=other['req'],allow=True))]:
                denied = page.request.post(base+'/api/lock/'+route,
                    headers={'Origin':base,'Authorization':'Bearer '+bearer} if bearer else {'Origin':base},data=body).json()
                assert denied.get('locked') is True and denied.get('ok') is not True and 'list' not in denied and 'token' not in denied
        assert list_pending()['list'] == rows
        assert approve(other['req'],False)['state']=='denied'
        assert poll(other['req'])['state']=='denied' and approve(other['req'],True)['ok'] is False
        after = list_pending()
        assert not after['list'] and after['recent'][0]['state']=='denied'
        access = dict(deniedWithoutAccess=True, viewerWriteDenied=True, malformedPreserved=True,
                      approvedOnce=True, duplicateRejected=True, deniedRetained=True,
                      counts=[len(before['list']),len(after['list'])])
        for _ in range(30):
            fresh = page.request.get(base+'/api/state', headers=headers).json()
            if fresh.get('configRevisionHint') == saved['revision']:
                break
            time.sleep(.25)
        assert fresh.get('configRevisionHint') == saved['revision']
        result = page.evaluate("""async ({code,viewer})=>{
          const {createClient}=await import('/nova/client.js');
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const routes={},fields=[];
          for(const role of ['edit','view']){
            const paths=role==='edit'?['/api/state','/api/v6/matches']:['/api/analyze'];
            const {api}=createClient(role==='edit'?{}:{getToken:()=>viewer});
            const read=async (...args)=>{
              const r=await api(...args);
              if(role==='view' && args[0].startsWith('/api/analyze') &&
                (r.code!==code || 'paper' in r || !r.paperHidden))throw Error('paper permission');
              return r;
            };
            const {cards}=await readCardEvidence({api:read,role,code,onlyPaths:paths,signal:new AbortController().signal});
            for(const c of cards){
              for(const r of c.routes)if(paths.includes(r.path))routes[r.path]=r.reason;
              for(const f of c.fields)if(paths.includes(f.route)){
                fields.push([c.cardId,f.route,f.field,f.state]);
              }
            }
          }
          return {routes,fields};
        }""",dict(code=quotes[0]['code'],viewer=status['token']))
        assert len(result['routes']) == 3 and result['fields']
        result.update(day=day, configRevision=saved['revision'], closeScan=meta, viewerPaperMasked=True, access=access)
    if business:
        assert meta and meta['day'] == day
        result = page.evaluate("""async day=>{
          const {createClient}=await import('/nova/client.js');
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const {api}=createClient(),watch='/api/fast-stock-moves/watch',work='/api/research/evidence-workbench';
          const data=await api('/api/strategy/dashboard?scope=close&day='+day);
          const {code,name,price}=data.items[0];
          const condition={direction:'above',price,approachDistance:0,expiresAt:Date.now()+86400000};
          const post=(path,body)=>api(path,{method:'POST',body});
          const raw='精选评分前5且股价低于20元';
          const {writeWatch}=await import('/nova/account-write.mjs');
          let written;
          const native=async (path,opts)=>{
            const reply=await api(path,opts);
            if(path===watch&&opts.method==='POST')written=reply;
            return reply;
          };
          const ctx={api:native,role:'edit',signal:new AbortController().signal};
          const reload=await writeWatch(ctx,{code,enabled:true,condition});
          if(!written?.ok||written.limit!==reload.limit||!written.limit||
             JSON.stringify(written.items)!==JSON.stringify(reload.items))throw Error('自选写读不一致');
          const input={action:'save-template',raw,requestId:crypto.randomUUID(),expectedRevision:0};
          const saved=await post(work,input),replay=await post(work,input);
          const templates=(await api(work+'?mode=templates')).result.templates;
          if(saved.ok!==true||saved.result?.raw!==raw||saved.result.revision!==1||
             saved.result.canTrade!==false||saved.result.id!==replay.result?.id||
             replay.result?.revision!==1||saved.result.templates?.length!==1||
             saved.result.templates[0].id!==templates[0]?.id)throw Error('模板版本冲突');
          for(const [path,body] of [[work,{...input,requestId:crypto.randomUUID()}],
             [watch,{code,enabled:true,condition:{...condition,price:0}}]]){
            let rejected=false;
            try{await post(path,body);}catch{rejected=true;}
            if(!rejected)throw Error('应拒绝无效价格或旧版本');
          }
          if(JSON.stringify((await api(watch)).items)!==JSON.stringify(reload.items)||
             JSON.stringify((await api(work+'?mode=templates')).result.templates)!==JSON.stringify(templates))
            throw Error('失败写入影响原记录');
          const row=reload.items.find(x=>x.code===code);
          if(!name||row?.name!==name||Object.keys(condition).some(k=>condition[k]!==row?.condition?.[k])||
            templates.length!==1||templates[0].raw!==raw)throw Error('business readback mismatch '+JSON.stringify([code,name,row]));
          const paths=[watch,work],routes={},fields=[];
          const {cards}=await readCardEvidence({api,code,onlyPaths:paths,role:'edit',signal:new AbortController().signal});
          for(const c of cards){
            for(const r of c.routes)if(paths.includes(r.path))routes[r.path]=r.reason;
            for(const f of c.fields)if(paths.includes(f.route))fields.push([c.cardId,f.route,f.field,f.state]);
          }
          return {routes,fields,watch:row,raw,snapshotId:data.snapshotId,
            saved:{limit:written.limit,items:written.items.length,templateCount:templates.length,
             revision:saved.result.revision,replayMatched:true,invalidWritePreserved:true}};
        }""", day)
        assert len(result['routes']) == 2 and result['snapshotId'] == meta['snapshotId']
        page.locator('#inCode').fill(quotes[0]['code'])
        page.locator('#btnStock').click()
        expect(page.locator('#metaKline')).to_contain_text('实报成交额', timeout=30000)
        result['chart'] = page.locator('#metaKline').text_content()
        assert not errors, errors
        return dict(day=day, **result)
    if delta:
        assert meta
        result = page.evaluate("""async code=>{
          const {createClient}=await import('/nova/client.js');
          const {readCardEvidence}=await import('/nova/card-audit.mjs');
          const {api}=createClient(),paths=['paper/ledger','research/news-evidence','research/shortline',
            'research/agent-status','lock/devices','auction-resonance','wash-trend','intraday-strong','kline']
            .map(x=>'/api/'+x);
          let bar=null;
          async function read(url,opts){
            const v=await api(url,opts);
            if(url.startsWith('/api/kline?')){
              const {source,amountMethod,amountUnit,receivedAt}=v.dataQuality;
              const {date,close,volume,amount}=v.rows.at(-1);
              bar={code:v.code,date,close,volume,amount,source,amountMethod,amountUnit,receivedAt};
            }
            return v;
          }
          const {cards}=await readCardEvidence({api:read,code,role:'edit',onlyPaths:paths,signal:new AbortController().signal});
          const routes={},fields=[];
          for(const c of cards){
            for(const r of c.routes)if(paths.includes(r.path))routes[r.path]=r.reason;
            for(const f of c.fields)if(paths.includes(f.route))fields.push([c.cardId,f.route,f.field,f.state]);
          }
          if(Object.keys(routes).length!==paths.length)throw Error('missing read');
          return {routes,fields,bar};
        }""", quotes[0]['code'])
        assert not errors, errors
        return dict(day=day, **result)
    if scan:
        report = check_scan(page, base, day, quotes)
        assert not errors, errors
        return report
    stocks = []
    if meta:
        linked = {}
        for kind, key in [('matches', 'matched'), ('scores', 'scored')]:
            if kind == 'scores':
                page.goto(base + '/nova/index.html#/lab/strategies')
            node = page.locator('[data-close-scan="' + kind + '"]').first
            total = meta['counts'][key]
            expect(node).to_contain_text('已读 ' + str(min(50, total)) + '/' + str(total), timeout=60000)
            for offset in range(50, total, 50):
                node.get_by_text('加载更多', exact=True).click()
                expect(node.locator('details')).to_have_count(min(offset+50, total), timeout=20000)
            titles = node.locator('summary').all_text_contents()
            codes = [re.search(r'(?<!\d)\d{6}(?!\d)', title)[0] for title in titles]
            assert len(set(codes)) == total == len(titles)
            if kind == 'scores':
                assert all(title.startswith(str(i+1)+' · ') for i, title in enumerate(titles))
            linked[kind] = dict(rows=total, pages=(total+49)//50, first=titles[:3])
            if total:
                node.locator('summary').first.click()
                expect(node.locator('details').first).to_contain_text(day)
                if kind == 'scores':
                    expect(node.locator('details').first).to_contain_text('今日换手')
                for width in [390, 1440]:
                    page.set_viewport_size(dict(width=width, height=900))
                    page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
                if links:
                    checks = [r for r in meta.get('turnoverChecks',[]) if kind=='matches' or r['prescreened']]
                    if checks:
                        node.get_by_text('查看换手交叉核验',exact=False).first.click()
                        for r in checks:
                            expect(node).to_contain_text(r['code']+' · 腾讯 '+str(r['quoteTurnover'])+'% · 同花顺 ')
                            expect(node).to_contain_text(r['rawHash'])
                    toggle = node.get_by_text('查看换手冲突',exact=False).first
                    conflicts = [r for r in meta['turnoverConflicts'] if kind=='matches' or r['prescreened']]
                    if conflicts:
                        toggle.click()
                        for row in conflicts:
                            expect(node).to_contain_text(row['code']+' · 腾讯 ')
                    with page.expect_response(lambda r: '/api/analyze?' in r.url and 'snapshot=' in r.url) as response:
                        node.locator('details').first.get_by_text('查看个股',exact=True).click()
                    detail = response.value.json()
                    assert detail.get('closeSnapshotId') == meta['snapshotId'], detail.get('error')
                    assert detail['code'] == codes[0] and detail['asOf'] == day
                    review = detail['fourteenReview']
                    assert review['status']=='available' and len(review['items'])==14, review.get('reason')
                    expect(page.locator('#metaKline')).to_contain_text('实报成交额',timeout=20000)
                    expect(page.locator('#outBasis')).to_contain_text('/14')
                    with page.expect_response(lambda r: '/api/research/strategy36?' in r.url and 'snapshot=' in r.url) as run:
                        page.get_by_text('复核 '+day+' 的 36 条规则',exact=True).click()
                    outcome = run.value.json()
                    assert outcome.get('ok') is True, outcome.get('error')
                    expect(page.locator('[data-rule]')).to_have_count(36)
                    assert outcome['closeSnapshotId'] == meta['snapshotId']
                    assert outcome['result']['quoteRecordId'] == review['quoteRecordId']
                    states = Counter(e['status'] for e in outcome['result']['evaluations'])
                    assert sum(states.values()) == 36
                    assert outcome['result']['canTrain'] is False and review['canTrade'] is False
                    rel = next(e for e in outcome['result']['evaluations'] if e['id']=='relative_strength')
                    disclosure = outcome['result'].get('disclosure')
                    metrics = {e['id']:e['checks'] for e in outcome['result']['evaluations'] if e['id'] in ['roe','earnings_accel','cashflow']}
                    if disclosure:
                        expect(page.get_by_text('东方财富财报 · 报告期 '+disclosure['reportDate'],exact=False).first).to_be_visible()
                    cash = outcome['result'].get('cashCents')
                    if cash:
                        expect(page.get_by_text(f'自由现金流 {(cash[0]-cash[1])/100:.2f} 元',exact=False).first).to_be_visible()
                    linked[kind].update(cashCents=cash,disclosure=disclosure,metrics=metrics,relative=rel['checks'],resolved=len(checks),code=codes[0],originalHistory=outcome['result'].get('originalHistory'),ruleCounts=dict(states),reportSource=review['historySource'],
                        availableAt=review['availableAt'],quoteRecordId=review['quoteRecordId'],
                        fourteen=[dict(i=r['i'],state='unknown' if r.get('unknown') else 'hit' if r.get('ok') else 'miss')
                                  for r in review['items']], rules=page.locator('[data-rule]').count(),
                        chart=page.locator('#metaKline').text_content(),conflicts=len(conflicts))
    if links:
        assert meta and not errors,errors
        # A real snapshot's URL must not quietly fall back to another code,
        # the online provider or a newer generation.
        stale = ('0' if meta['snapshotId'][0]!='0' else '1')+meta['snapshotId'][1:]
        symbol = linked['scores']['code']
        for route in ['analyze?code='+symbol+'&day='+day,
                      'kline?prefer=reported&code='+symbol+'&day='+day,
                      'research/strategy36?symbol='+symbol+'&date='+day]:
            denial = page.request.get(base+'/api/'+route+'&snapshot='+stale,
                        headers={'Authorization':'Bearer '+token}).json()
            assert denial.get('ok') is False and not {'rows','result','currentQuote'}.intersection(denial)
        return dict(day=day, closeScan=meta, linked=linked, staleSnapshotRejected=True)
    if meta:
        page.goto(base + '/nova/index.html#/lab/learning')
        page.get_by_text('已有学习进度', exact=True).first.click()
        page.get_by_text('核对收盘样本标签', exact=True).first.click()
        page.get_by_text('下一根前复权日线涨幅').first.wait_for()
    if pools:
        assert not errors, errors
        return dict(**result, linked=linked)
    if meta and os.environ.get('V6_BACKGROUND_EVIDENCE_DIR'):
        page.goto(base + '/nova/index.html#/pulse/etf')
        page.get_by_text('查看深交所月报原表').first.wait_for(state='attached')
    for row in ([] if meta else quotes):
        code = row['code']
        page.locator('#inCode').fill(code)
        page.locator('#btnStock').click()
        page.get_by_text('复核 ' + day + ' 的 36 条规则', exact=True).click()
        page.wait_for_function("document.querySelectorAll('[data-rule]').length===36")
        stock = page.locator('#outStock').inner_text()
        assert code in stock and format(row["price"], ".12g") in stock
        assert '状态=ok' in page.locator('#metaStock').inner_text()
        assert day in page.locator('#metaKline').inner_text()
        basis = page.locator('#outBasis').inner_text()
        assert '/14' in basis and '证据不足' in basis
        stocks.append(dict(code=code, close=row['price'], day=day,
                           rules=page.locator('[data-rule]').count()))
    page.goto(base + '/nova/index.html?symbol=' + quotes[0]['code'] + '#/settings/diagnostics')
    from phoenix_card_dom import card_rows, TOTAL
    cards = card_rows(page)
    assert [card[0][:3] for card in cards] == [f'C{i:02d}' for i in range(1, 41)]
    for width in [1440, 390]:
        page.set_viewport_size(dict(width=width, height=900))
        page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
    if meta:
        assert not errors, errors
        if os.environ.get('V6_REVIEW_POOL_FILE'):
            assert any('封板率' in line for line in cards[39]), cards[39]
        routes = {}
        fields = []
        for card in cards:
            match = TOTAL.search(card[0])
            if match:
                fields.append(tuple(map(int, match.groups())))
            for line in card[1:]:
                parts = line.split(' · ')
                if (line.startswith('/api/') and len(parts) > 1 and
                        parts[1].startswith(('已读取', '业务条件', '数据异常', '证券代码不匹配', '缺少可验证', '回包未通过', 'HTTP ', '请求失败'))):
                    assert routes.setdefault(parts[0], parts[1]) == parts[1]
        passed = sum(v == '已读取' for v in routes.values())
        actual = sum(a for a, _ in fields)
        assert len(routes) == 68 and sum(b for _, b in fields) == 297
        totals = dict(read=passed, outstandingRoutes=len(routes)-passed, exactFields=actual,
                      outstandingFields=297-actual, contractedCards=len(fields))
        return dict(coverage=coverage, totals=totals, linked=linked, closeScan=meta, cards=cards, widths=[1440, 390])
    # Exercise the actual editor controls only in the temporary account.
    code = quotes[0]['code']
    page.goto(base + '/nova/index.html#/opportunities/movement')
    summary = page.get_by_text('自选监控', exact=True)
    panel = summary.locator('..')
    count = panel.get_by_role('status')
    remove = panel.get_by_role('button', name=re.compile('移除 .*' + code + '$'))
    summary.click()
    expect(count).to_have_text(re.compile(r'^0 / [1-9]\d* 只$'))
    panel.get_by_label('自选股票代码').fill(code)
    panel.get_by_text('加入自选', exact=True).click()
    expect(remove).to_be_visible()
    page.reload()
    summary.click()
    expect(remove).to_be_visible()
    remove.click()
    expect(count).to_have_text(re.compile(r'^0 / [1-9]\d* 只$'))
    page.reload()
    summary.click()
    expect(count).to_have_text(re.compile(r'^0 / [1-9]\d* 只$'))
    expect(remove).to_have_count(0)
    assert not errors, errors
    return dict(coverage=coverage, stocks=stocks, cards=cards, watch=dict(code=code, countsAfterReload=[1, 0]), widths=[1440, 390])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['quotes', 'observations', 'breadth', 'report']:
        parser.add_argument(name, type=Path)
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--observe', action='store_true', help='Capture original data through the 36-rule workspace')
    modes.add_argument('--book-risk', action='store_true', help='Verify account boundaries and maintenance on a new disposable instance')
    modes.add_argument('--book', action='store_true', help='Check manual declarations in a new disposable instance')
    modes.add_argument('--workload', action='store_true', help='Reconcile original local queue and follow-up counts')
    modes.add_argument('--authority',action='store_true',help='Test native editor paper risk workflow on an empty temporary book')
    modes.add_argument('--coverage',action='store_true',help='Reconcile component and research coverage against the native reports')
    modes.add_argument('--supply',action='store_true',help='Check the selected stock financial evidence through C39 and C40')
    modes.add_argument('--integrated',action='store_true',help='Exercise normal startup, original pools, stock, watch and book')
    modes.add_argument('--paging',action='store_true',help='Verify both roles on close pool and score pages')
    modes.add_argument('--cache-chain',action='store_true',help='Exercise historical cache and disk workbench')
    modes.add_argument('--indices',action='store_true',help='Verify four historical index cards')
    modes.add_argument('--archive', action='store_true', help='Verify sealed research pagination, historical replay and export')
    modes.add_argument('--receiver', action='store_true', help='Verify native radar subscription writes under both roles')
    modes.add_argument('--read-roles', action='store_true', help='Validate authenticated read contracts with distinct editor and viewer sessions')
    modes.add_argument('--preferences', action='store_true', help='Verify assistant and automation settings in a temporary instance')
    modes.add_argument('--devices', action='store_true', help='Check two independent device registrations and authorized cleanup')
    modes.add_argument('--access-ui', action='store_true', help='Verify C15 permissions and both decisions on the device page')
    modes.add_argument('--links', action='store_true', help='Check scan to analysis, candle and 36-rule links')
    modes.add_argument('--financial', action='store_true', help='Verify original disclosure fetch and both financial diagnostics')
    modes.add_argument('--pools', action='store_true', help='Read dated matches, dashboard and permission-bound fields')
    modes.add_argument('--business', action='store_true', help='Verify editor saves against a real ranked security')
    modes.add_argument('--delta', action='store_true', help='Only read the affected close, ledger and research contracts')
    modes.add_argument('--scan', action='store_true', help='Compare C03 and C20 on an archive with positive hits')
    args = parser.parse_args()
    if args.report.exists():
        parser.error('Please supply a new report path.')
    quotes = json.loads((args.quotes / 'quotes.json').read_text())
    assert len(quotes) >= 3 and len({q['code'] for q in quotes}) == len(quotes)
    with tempfile.TemporaryDirectory() as temp, socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
        sock.close()
        base = 'http://127.0.0.1:' + str(port)
        if args.workload:
            shutil.copytree(args.observations.resolve().parent / 'stock-research-followups',
                            Path(temp) / 'data' / 'stock-research-followups')
        process, password = launch(Path(temp), args.quotes.resolve(), args.observations.resolve(),
                                   args.breadth.resolve(), port, args.financial, integrated=args.integrated)
        try:
            for _ in range(300):
                if process.poll() is not None:
                    raise RuntimeError('Temporary server exited')
                try:
                    with urlopen(base + '/api/lock/status', timeout=1):
                        break
                except OSError:
                    time.sleep(0.2)
            else:
                raise TimeoutError('Temporary server did not start')
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
                if args.coverage:
                    from verify_coverage49 import verify as verify_coverage
                    page=browser.new_page(service_workers='block')
                    login=page.request.post(base+'/api/lock/unlock',data=dict(password=password,role='edit',fp='FAYO_QA_COVERAGE_EDITOR')).json()
                    headers={'Authorization':'Bearer '+login['token'],'Origin':base}
                    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(login['token'])+");localStorage.setItem('qd_role','edit')")
                    original=json.loads(Path(os.environ['V6_REVIEW_POOL_FILE']).read_text())['result']
                    report=verify_coverage(page,base,password,headers,original['day'])
                elif args.authority or args.supply:
                    from verify_supply_authority import check
                    original=json.loads(Path(os.environ['V6_REVIEW_POOL_FILE']).read_text())['result']
                    report=check(browser,base,password,original,args.authority)
                elif args.integrated:
                    from verify_integrated_stock import check
                    report=check(browser,base,password)
                else:
                    report = verify(browser, base, password, quotes, args.breadth, args.scan, args.delta, args.business, args.pools, args.financial, args.links, args.access_ui, args.workload, Path(temp), args.book, args.book_risk, args.observe, args.devices, args.preferences, args.read_roles, args.receiver, args.archive, args.indices, args.cache_chain, args.paging)
                browser.close()
            with args.report.open('x') as output:
                json.dump(report, output, ensure_ascii=False, indent=2)
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == '__main__':
    main()
