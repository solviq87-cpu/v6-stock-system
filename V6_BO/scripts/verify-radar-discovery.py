"""Historical radar publication only. Empty journal, original clocks and service, no external traffic."""
import json,sys,hashlib,shutil,subprocess,time
from pathlib import Path
from unittest.mock import patch
from verify_momentum200 import replay_at
from verify_brief58 import main,local_pair,expect

source,roster,history=[Path(s).resolve() for s in sys.argv[2:5]]
day='2026-12-23'
at=1798005030870
raw=(source/f'stocks-{at}.json').read_bytes()
batch=json.loads(raw)
assert batch['at']==at
digest=hashlib.sha256()
for f in sorted(history.iterdir()):digest.update(f.name.encode()+hashlib.sha256(f.read_bytes()).digest())
assert digest.hexdigest()==json.loads((source/'prior-history.json').read_text())['sha256']
def setup(original):
    def launch(root,*a,**kw):
        shutil.copytree(roster/day,root/'data/exchange-roster'/day)
        cache=root/'.kline_cache'
        cache.mkdir()
        for path in (source/'.kline_cache').glob('*.json'):
            d=json.loads(path.read_bytes())
            if 0<d.get('receivedAt',0)<=at:shutil.copyfile(path,cache/path.name)
        real=subprocess.Popen
        def configure(cmd,**opts):
            assert opts['cwd']==root and opts['env']['V6_ISOLATED_BOOT_SMOKE']=='1'
            opts['env']['V6_CLOSE_HISTORY_DIR']=str(history)
            with (root/'server.js').open('a') as out:
                out.write("""
const replayTimer=setInterval(()=>{
 if(!fs.existsSync('publication.json'))return;
 const x=JSON.parse(fs.readFileSync('publication.json','utf8'));
 if(Date.now()<x.at)return;
 clearInterval(replayTimer);
 if(x.snapshotVersion!==require('./src/server/market-snapshot-runtime').snapshotVersionOf(x)||
    x.rows.some(q=>q.receivedAt>x.at||q.quoteAt>x.at))throw Error('invalid original');
 fs.writeFileSync('admitted',String(Date.now()));
 observePublicRadarQuotes(x.rows,'all-market-publication',{receivedAt:x.at,snapshotVersion:x.snapshotVersion});
},100);
""")
            block=root/'offline.cjs'
            block.write_text("""const net=require('node:net'),connect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){
 const o=Array.isArray(args[0])?args[0][0]:args[0];
 if(!['localhost','127.0.0.1','::1'].includes(o?.host)){
   process.nextTick(()=>this.destroy(Error('offline replay')));return this;
 }
 return connect.apply(this,args);
};
""")
            opts['env']['NODE_OPTIONS']='--require='+str(block)
            return real(cmd,**opts)
        with patch.object(subprocess,'Popen',configure):return original(root,*a,**kw)
    return launch
def run(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    pages=[(edit,'edit',key),(view,'view',visitor)]
    for page,role,tok in pages:
        page.clock.install(time=(at-25000+int(time.time()*1000)-epoch)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(tok)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        host=page.locator('[data-radar-receipt-panel]').first
        log=host.locator('[data-radar-runtime-log]')
        if not log.evaluate('el=>el.open'):log.locator('summary').click()
        expect(log).to_be_visible()
        page.evaluate("""()=>{
          const host=document.querySelector('[data-radar-receipt-panel]');
          window.observed=[];
          new MutationObserver(()=>{
           const queue=host.querySelector('[data-radar-queue]'),log=host.querySelector('[data-radar-runtime-log]');
           if(!queue||!log.open)return;
           const progress=host.querySelector('[data-radar-publication-progress]');
           const levels=Array.from(progress.querySelectorAll('progress'),x=>[x.value,x.max]);
           const lines=log.innerText.split('\\n').filter(x=>x.includes('批次 ')||x.includes('公开子批'));
           const point={queue:queue.innerText,version:queue.dataset.radarQueue,levels,lines:lines.slice(0,3)};
           if(JSON.stringify(point)!==JSON.stringify(window.observed.at(-1)))window.observed.push(point);
          }).observe(host,{subtree:true,childList:true,characterData:true});
        }""")
    def radar():
        return edit.request.get(base+'/api/state',headers=headers).json()['opportunityRadar']
    before=radar()
    assert not before['items']
    (root/'batch.tmp').write_bytes(raw)
    (root/'batch.tmp').rename(root/'publication.json')
    paths=[]
    for page,role,tok in pages:
        page.wait_for_function('window.observed.some(o=>o.queue.includes("待处理已清空"))',timeout=57000)
        states=page.evaluate('window.observed')
        paths.append(dict(role=role,width=page.viewport_size['width'],states=states))
    final=radar()
    cov=final['scanProgress']['publicationCoverage']
    assert not events.read_text() and not cov['fullMarketCertified'] and not cov['canTrade']
    assert cov['snapshotVersion']==batch['snapshotVersion'] and cov['rosterReceivedAt']<=at
    assert cov['listed']==cov['processedListed']==cov['evaluatedListed']==len(batch['rows'])==5583
    quotes={r['code']:r for r in batch['rows']}
    originals={}
    for p in (source/'signal-evidence'/day).glob('*/*.json'):
        r=json.loads(p.read_bytes())['evidence']['inputs']['metrics'].get('opportunityRadar')
        if r and r['publicMarketDiscovery'] and r['revision']==1 and r['firstDiscoveredAt']<=at+15000:
            originals[r['code']]=r
    expected={k for k,r in originals.items() if r['firstDiscoveredAt']>=at}
    assert len(expected)==6
    hits={}
    for r in final['items']:
        code=r['code']
        assert code in originals and code not in hits and r['publicMarketDiscovery']
        q=quotes[code]
        old=originals[code]
        assert r['firstQuoteAt']==q['quoteAt'] and r['firstPrice']==q['price']
        assert q['quoteAt']<=q['receivedAt']<=at<=r['firstDiscoveredAt']<=q['quoteAt']+15000
        if code in expected:
            assert r['firstQuoteAt']==old['firstQuoteAt'] and r['firstPrice']==old['firstPrice']
        rules={x['id']:x['version'] for x in r['strategyEvidence']}
        assert rules and set(rules)=={x['id'] for x in old['strategyEvidence']}
        hits[code]=dict(root=r['rootSignalId'],originalRoot=old['rootSignalId'],rules=rules,
            originalVersion=old['strategyVersion'],originalFirst=old['firstDiscoveredAt'],sameBatch=code in expected,
            quoteAt=q['quoteAt'],price=q['price'],receivedAt=q['receivedAt'],discoveredAt=r['firstDiscoveredAt'])
    assert expected<=hits.keys(),sorted(expected-hits.keys())
    for (page,role,tok),path in zip(pages,paths):
        states=path['states']
        assert '处理中' in states[0]['queue'] and '待处理已清空' in states[-1]['queue']
        assert all(x['version']==batch['snapshotVersion'] for x in states)
        assert all(a['levels'][1][0]<=b['levels'][1][0] for a,b in zip(states,states[1:]))
        assert states[-1]['levels']==[[5583,5583]]*2
        assert any('5583/5583' in line and batch['snapshotVersion'][:12] in line for line in states[-1]['lines'])
        panel=page.locator('[data-opportunity-radar]').first
        expect(panel.locator('[data-radar-code]')).to_have_count(len(hits))
        path['cards']={}
        for code,hit in hits.items():
            card=panel.locator('[data-radar-code="'+code+'"]')
            lines=card.locator('[data-radar-rule]').all_text_contents()
            assert all(any(key in line and version in line for line in lines) for key,version in hit['rules'].items()),(code,lines[:1])
            assert hit['root'] in card.text_content()
            path['cards'][code]=lines
    assert not events.read_text()
    return dict(live=False,paths=paths,coverage=cov,archivedInputRoots=0,hits=hits,priorSha256=digest.hexdigest(),
        admittedAt=int((root/'admitted').read_text()),pushCalls=0,inputSha256=hashlib.sha256(raw).hexdigest())

if __name__=='__main__':
    epoch=int(time.time()*1000)
    main(run,lambda original:replay_at(original,at-25000,setup,origin_ms=epoch))
