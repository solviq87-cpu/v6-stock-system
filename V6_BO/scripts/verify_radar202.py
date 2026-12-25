"""R14/15. Observe original public scan transitions via the product event stream.
The temporary instance replays a retained batch, not an intraday verification."""
import json,sys,time,subprocess
from pathlib import Path
from verify_momentum200 import replay_at
from verify_publication194 import prepare,local_pair,main,expect

def run(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    pages=[(edit,'edit',key),(view,'view',visitor)]
    for page,role,tok in pages:
        page.clock.set_fixed_time((at+60000)/1000)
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
    initial={r['code']:r['rootSignalId'] for r in before['items']}
    assert initial and not before['error']
    (root/'batch.tmp').write_bytes(raw)
    (root/'batch.tmp').rename(root/'radar-input.json')
    paths=[]
    for page,role,tok in pages:
        page.wait_for_function('window.observed.some(o=>o.queue.includes("待处理已清空"))',timeout=30000)
        states=page.evaluate('window.observed')
        print(role,[(x['queue'],x['levels']) for x in states],flush=True)
        assert len(states)>=2 and any('处理中' in x['queue'] and x['levels'][1][0]<total for x in states)
        assert all(x['version']==batch['snapshotVersion'] and len(x['levels'])==2 and all(y[1]==total for y in x['levels']) for x in states)
        assert states[-1]['levels'][1][0]==total and all('中止 0 只' in x['queue'] for x in states)
        assert any('仅基础筛选' in line for x in states for line in x['lines'])
        assert any(batch['snapshotVersion'][:12] in line for x in states for line in x['lines'])
        assert all(a['levels'][1][0]<=b['levels'][1][0] for a,b in zip(states,states[1:]))
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
        paths.append(dict(role=role,width=page.viewport_size['width'],states=states))
    final=radar()
    coverage=final['scanProgress']['publicationCoverage']
    assert coverage['day']==day and coverage['rosterSha256']==roster['sha256']
    assert coverage['snapshotVersion']==batch['snapshotVersion'] and coverage['listed']==total
    assert coverage['processedListed']==total and not coverage['fullMarketCertified']
    assert initial=={r['code']:r['rootSignalId'] for r in final['items']}
    assert not events.read_text() and all(not r['currentValid'] for r in final['items'])
    return dict(paths=paths,live=False,replayAt=at,archivedRoots=len(initial),pushCalls=0,coverage=final['scanProgress']['publicationCoverage'])

if __name__=='__main__':
    raw=(Path(sys.argv[2])/'stocks_snapshot.json').read_bytes()
    batch=json.loads(raw)
    day=time.strftime('%Y-%m-%d',time.gmtime(batch['at']/1000+8*3600))
    roster=json.loads(subprocess.check_output(['node','-e',"""
const r=require('./src/server/exchange-roster').createExchangeRoster(process.argv[1]).forDay(process.argv[2]);
console.log(JSON.stringify({total:r.codes.size,sha256:r.sha256,receivedAt:r.receivedAt}));
""",str(Path(sys.argv[3]).resolve()),day],cwd=Path(__file__).resolve().parents[1]))
    total=roster['total']
    assert total and roster['receivedAt']<=batch['at']+300000
    at=batch['at']+300000
    main(run,lambda original:replay_at(original,at,prepare))
