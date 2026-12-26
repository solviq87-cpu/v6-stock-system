"""Original public queue coverage on a retained batch. No live signal, alert or clock substitution."""
import json,sys,shutil,time,subprocess,os
from unittest.mock import patch
from pathlib import Path
from verify_brief58 import local_pair,main,expect

def prepare(original):
    def start(root,*args,**kw):
        shutil.copytree(Path(sys.argv[3])/'data/exchange-roster',root/'data/exchange-roster')
        shutil.copytree(Path(sys.argv[4])/'.kline_cache',root/'.kline_cache')
        for source in (Path(sys.argv[5])/'data/signal-evidence').glob('*/*/*.json'):
            record=json.loads(source.read_text())
            row=record['evidence']['inputs']['metrics'].get('opportunityRadar')
            if row and row.get('publicMarketDiscovery') is True:
                dest=root/'data/signal-evidence'/source.parent.parent.name/source.parent.name/source.name
                dest.parent.mkdir(parents=True,exist_ok=True)
                shutil.copyfile(source,dest)
        real=subprocess.Popen
        def configure(*a,**opts):
            if os.environ.get('V6_CLOSE_HISTORY_DIR'):
                opts['env']['V6_CLOSE_HISTORY_DIR']=os.environ['V6_CLOSE_HISTORY_DIR']
            return real(*a,**opts)
        with patch.object(subprocess,'Popen',configure):
            return original(root,*args,radar_input=True,**kw)
    return start

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    pages=[(edit,'edit',key),(view,'view',visitor)]
    for page,role,tok in pages:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
    raw=(Path(sys.argv[2])/'stocks_snapshot.json').read_bytes()
    snap=json.loads(raw)
    initial=edit.request.get(base+'/api/state',headers=headers).json()['opportunityRadar']
    assert initial['total'] and not initial['error']
    before={row['code']:row['rootSignalId'] for row in initial['items']}
    ages=json.loads(subprocess.check_output(['node','-e',"""
const q=require('./src/core/quote-observation-view'),s=JSON.parse(require('fs').readFileSync(0,'utf8'));
const ages=s.rows.map(x=>s.at-x.quoteAt).sort((a,b)=>a-b);
console.log(JSON.stringify({min:ages[0],max:ages.at(-1),median:ages[Math.floor(ages.length/2)],
 base:s.rows.filter(x=>q.baseQuoteEligibility(x,s.at).screeningEligible).length,
 instant:s.rows.filter(x=>q.quoteUseEligibility(x,s.at).canNotify).length,
 sources:[...new Set(s.rows.map(x=>x.quoteSource))]}));
"""],cwd=root,input=raw))
    start=int(time.time()*1000)
    assert 15000<start-snap['at']<600000
    (root/'in.tmp').write_bytes(raw)
    (root/'in.tmp').rename(root/'radar-input.json')
    reads=[]
    for i in range(75):
        r=edit.request.get(base+'/api/state',headers=headers).json()['opportunityRadar']
        p=r['scanProgress']
        c=p.get('publicationCoverage')
        if c:
            assert c['snapshotVersion']==snap['snapshotVersion'] and c['receivedAt']==snap['at']
            print(c['counts'])
            reads.append({k:p[k] for k in ('publicationCoverage','work','lastBatch')})
            if c['counts']['pending']==0:break
        time.sleep(.25)
    assert len(reads)>1 and c['counts']['pending']==0 and before=={row['code']:row['rootSignalId'] for row in r['items']}
    assert all(not row['currentValid'] and not row['canTrade'] for row in r['items'])
    panels=[]
    for page,role,tok in pages:
        page.reload(wait_until='domcontentloaded')
        host=page.locator('[data-radar-receipt-panel]').first
        scan=host.locator('details').first
        title=scan.locator('summary').first
        expect(title).to_contain_text('公开扫描')
        if not scan.evaluate('el=>el.open'):title.click()
        expect(scan).to_contain_text(snap['snapshotVersion'][:12])
        expect(scan).to_contain_text('其中仅基础筛选')
        text=scan.inner_text()
        history=host.locator('[data-radar-runtime-log]')
        if not history.evaluate('el=>el.open'):history.locator('summary').click()
        expect(history).to_contain_text('仅基础筛选')
        print(text[:570])
        progress=host.locator('[data-radar-publication-progress]')
        expect(progress).to_contain_text('实算 '+str(c['evaluatedListed'])+'/'+str(c['listed']))
        branches=c['branches']
        expect(progress).to_contain_text('至少核对一条公开规则（含缓存） '+str(branches['checked'])+'/'+str(c['listed']))
        assert '至少核对一条 '+str(branches['checked'])+' 只' in text and '均未检查 '+str(branches['notChecked'])+' 只' in text
        assert '至少一条匹配 '+str(branches['withMatch'])+' 只' in text
        expect(page.locator('[data-opportunity-radar]').first.locator('[data-radar-code]')).to_have_count(len(before))
        panels.append(dict(role=role,width=page.viewport_size['width'],coverage=text,progress=progress.inner_text(),
            example=next(t for t in history.inner_text().splitlines() if '仅基础筛选' in t)))
    assert not events.read_text()
    assert c['listed']==c['evaluatedListed']==len(snap['rows'])==len({row['code'] for row in snap['rows']})
    for read in reads:
        batch=read['lastBatch']
        if batch:
            assert batch['qualified']==0 and batch['ruleExecution']['baseOnly']==batch['received']
            assert batch['ruleExecution']['modes']['evaluated']==batch['received']
    return dict(agesAtPublication=ages,originalRoots=len(before),reads=reads,panels=panels,pushCalls=0,live=False,startedAt=start,
        inputRows=len(snap['rows']),snapshot=snap['snapshotVersion'],receivedAt=snap['at'])
if __name__=='__main__':main(verify,prepare)
