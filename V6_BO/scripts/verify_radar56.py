"""Verify the public radar runtime readout and private settings on a disposable server."""
import argparse
import json
from pathlib import Path
import re
import runpy
import secrets
import shutil
import socket
import subprocess
import tempfile
import time

from playwright.sync_api import expect, sync_playwright

launch = runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
ROUTE = '/api/opportunity-radar'


def boundary(page, base, edit, view, day):
    url = base+ROUTE
    edit_headers = {'Origin':base,'Authorization':'Bearer '+edit}
    view_headers = {'Origin':base,'Authorization':'Bearer '+view}

    def record(response):
        result=response.json()
        return {'http':response.status,'ok':result.get('ok'),'locked':result.get('locked',False)}

    baseline = page.request.get(url,headers=edit_headers).json()
    assert baseline['ok'] and baseline['result']['watches']==[]
    revision=baseline['result']['revision']
    draft={'action':'watch-save','revision':revision,'watch':{
        'name':'隔离校验条件','scope':'stock','target':'600000','metric':'price','op':'>=','value':1000000,
        'unit':'元','band':0,'seconds':300,'end':int(time.time()*1000)+3600000,'rearm':False}}
    result={}
    for role,headers in [('anonymous',{'Origin':base}),('viewer',view_headers)]:
        for method in ('GET','POST'):
            denial = record(page.request.fetch(url,method=method,headers=headers,
                                                data=draft if method=='POST' else None))
            assert denial['ok'] is not True and denial['locked']==(role=='anonymous'), (role,method,denial)
            result[role+'Default'+method]=denial
    for role,headers in [('viewer',view_headers),('editor',edit_headers)]:
        public = page.request.get(url,headers=headers,params={'view':'market-frame','day':day})
        assert public.ok and public.json()['ok']
        frame=public.json()['frame']
        result[role+'MarketFrame']=dict(record(public),frameAvailable=frame is not None)
    invalid = record(page.request.post(url,headers=edit_headers,data={'action':'unsupported','revision':revision}))
    assert invalid['ok'] is False
    result['editorInvalidAction']=invalid
    duplicate=record(page.request.get(url+'?view=market-frame&view=research&day='+day,headers=edit_headers))
    assert duplicate['http']==400 and duplicate['ok'] is False
    result['editorDuplicateSelector']=duplicate
    unsupported=record(page.request.get(url+'?view=unsupported',headers=edit_headers))
    assert unsupported['http']==400 and unsupported['ok'] is False
    result['editorUnknownView']=unsupported
    method_scope=record(page.request.post(url+'?view=market-frame&day='+day,headers=edit_headers,data=draft))
    assert method_scope['http']==400 and method_scope['ok'] is False
    assert page.request.get(url,headers=edit_headers).json()['result']==baseline['result']
    result['editorWrongMethodScope']=method_scope
    added = page.request.post(url,headers=edit_headers,data=draft).json()
    assert added['ok'] and added['result']['revision']==revision+1
    watch=added['result']['watches'][0]
    assert watch['name']=='隔离校验条件' and watch['active']==0 and watch['log']==[]
    assert page.request.get(url,headers=edit_headers).json()['result']==added['result']
    stale = record(page.request.post(url,headers=edit_headers,data=draft))
    assert stale['http']==409 and stale['ok'] is False
    assert page.request.get(url,headers=edit_headers).json()['result']==added['result']
    removal=page.request.post(url,headers=edit_headers,data={'action':'watch-remove','id':watch['id'],'revision':revision+1}).json()
    assert removal['ok'] and removal['result']['revision']==revision+2 and removal['result']['watches']==[]
    assert page.request.get(url,headers=edit_headers).json()['result']==removal['result']
    result['editorLifecycle']={'initialRevision':revision,'savedRevision':revision+1,'stale':stale,
                               'removedRevision':revision+2,'active':0,'watchEvents':0}
    return result


def real_observation_replay(directory, source_file):
    program=r"""
      const fs=require('node:fs'),path=require('node:path');
      const {aShareCalendarDate}=require('./src/core/a-share-calendar');
      const {createOpportunityRadar}=require('./src/server/opportunity-radar');
      const src=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));
      const quotes=src.snapshot.stocks;
      const root=path.join(process.cwd(),'radar-observation-replay');
      fs.mkdirSync(root,{mode:0o700});
      const now=Date.now();
      const radar=createOpportunityRadar({root,clock:()=>now});
      radar.observe({quotes,publicOnly:true,now});
      const result=radar.view({day:aShareCalendarDate(now),now,publicOnly:true,actor:'view'});
      process.stdout.write(JSON.stringify({result,sourceDay:src.snapshot.date,inputCount:quotes.length}));
    """
    result=json.loads(subprocess.check_output(['node','-e',program,str(source_file)],cwd=directory,text=True,timeout=30))
    radar=result['result']
    scan=radar['scanProgress']
    assert result['inputCount']>0 and radar['total']==0 and radar['canTrade'] is False
    assert scan['publicationCoverage'] is None and scan['progressPercent'] is None
    assert scan['lastBatch']['received']==result['inputCount'] and scan['lastBatch']['qualified']==0
    assert len(scan['runtimeLog']['entries'])==1
    assert scan['runtimeLog']['entries'][0]['kind']=='public-batch'
    return result


def ui(page, base, width, role, token, observed):
    action=lambda element: (element.tap if width<400 else element.click)()
    page.add_init_script(f"localStorage.setItem('qd_device',{json.dumps(token)});localStorage.setItem('qd_role',{json.dumps(role)})")
    url=base+'/nova/index.html#/opportunities/intraday'
    page.goto(url,wait_until='domcontentloaded')
    panel=page.locator('[data-opportunity-radar]').first
    progress=panel.get_by_role('region',name='策略扫描进度')
    expect(progress).to_be_visible(timeout=45000)
    expect(progress.locator('progress')).to_have_count(0)
    actual_progress=progress.inner_text()
    assert '未知' in actual_progress or '未保留' in actual_progress
    log=panel.locator('[data-radar-runtime-log]')
    action(log.locator('summary'))
    expect(log).to_contain_text(re.compile('尚未记录公开事件|公开运行日志不可用'))
    live_log=log.inner_text()
    assert panel.evaluate('(node) => node.scrollWidth <= node.clientWidth + 1')
    result={'width':width,'role':role,'originalRoute':{'progress':actual_progress,'log':live_log}}

    # The real producer processed original dated quotes during an explicit
    # replay on this isolated host. Use only its output to exercise the same
    # panel; normal HTTP /api/state is never represented as running this batch.
    def deliver(route):
        response=route.fetch(timeout=20000,max_retries=2)
        before=response.json()
        before['opportunityRadar']=observed['result']
        route.fulfill(response=response,json=before)

    path=re.compile(r'/api/state(?:\?|$)')
    page.route(path,deliver)
    try:
        page.reload(wait_until='domcontentloaded')
        panel=page.locator('[data-opportunity-radar]').first
        log=panel.locator('[data-radar-runtime-log]')
        action(log.locator('summary'))
        expect(log).to_contain_text('公开子批 0/'+str(observed['inputCount'])+' 行合格',timeout=25000)
        progress=panel.get_by_role('region',name='策略扫描进度')
        expect(progress).to_contain_text('进度未知')
        expect(progress.locator('progress')).to_have_count(0)
        result['separateProducerReplay']={'at':observed['result']['asOf'],'sourceDay':observed['sourceDay'],
            'inputCount':observed['inputCount'],'qualifyingRows':0,'log':log.inner_text(),'progress':progress.inner_text()}
    finally:
        page.unroute(path,deliver)
    return result


def main():
    p=argparse.ArgumentParser()
    for arg in ('quotes','observations','breadth','source','output'):
        p.add_argument('--'+arg,required=True,type=Path)
    args=p.parse_args()
    with tempfile.TemporaryDirectory() as scratch:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        directory=Path(scratch)
        server,password=launch(directory,args.quotes,args.observations,args.breadth,port)
        base=f'http://127.0.0.1:{port}'
        try:
            with sync_playwright() as playwright:
                browser=playwright.chromium.launch(executable_path=shutil.which('chromium'))
                bootstrap=browser.new_page(service_workers='block')
                for _ in range(100):
                    try:
                        if bootstrap.request.get(base+'/api/lock/status',timeout=1000).ok:
                            break
                    except Exception:
                        time.sleep(.3)
                edit=bootstrap.request.post(base+'/api/lock/unlock',data={
                    'password':password,'role':'edit','fp':'FAYO_QA_RADAR56_EDIT'}).json()['token']
                headers={'Origin':base,'Authorization':'Bearer '+edit}
                viewer_password=secrets.token_hex(18)
                assert bootstrap.request.post(base+'/api/lock/setup',headers=headers,data={
                    'role':'view','password':viewer_password,'currentPassword':password}).json()['ok']
                pending=bootstrap.request.post(base+'/api/lock/unlock',data={
                    'role':'view','password':viewer_password,'fp':'FAYO_QA_RADAR56_VIEW'}).json()['req']
                assert bootstrap.request.post(base+'/api/lock/pending-approve',headers=headers,data={
                    'req':pending,'allow':True}).json()['ok']
                view=bootstrap.request.get(base+'/api/lock/pending-status?req='+pending).json()['token']
                observed=real_observation_replay(directory,args.source)
                report={'marketModuleDay':observed['sourceDay'],'boundary':boundary(bootstrap,base,edit,view,observed['sourceDay']),
                        'browser':[]}
                args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
                for width,role,key in [(1440,'edit',edit),(390,'view',view)]:
                    page=browser.new_page(viewport={'width':width,'height':940},has_touch=width<400,service_workers='block')
                    try:
                        report['browser'].append(ui(page,base,width,role,key,observed))
                    except Exception as error:
                        report['browser'].append({'width':width,'role':role,'failure':(str(error) or type(error).__name__).splitlines()[0]})
                        print(error,flush=True)
                    args.output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
                    page.close()
        finally:
            server.terminate()
            server.wait()
    return any('failure' in row for row in report['browser'])


if __name__=='__main__':
    raise SystemExit(main())
