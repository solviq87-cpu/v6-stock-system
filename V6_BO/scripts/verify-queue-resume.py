"""SYS10. Two distinct archived decisions for one security, interrupted queue and restarted product."""
import json,os,shutil,signal,subprocess
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_restore61 import instance

WORKER=r"""
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const q=require('./src/core/stock-observation-queue'),store=require('./src/core/stock-observation-store');
const [stage,...sources]=process.argv.slice(1);
const root=path.resolve('data/stock-observation-queue'),archive=path.resolve('observations');
const originals=sources.map(f=>JSON.parse(fs.readFileSync(f)));
const ids=originals.map(raw=>{
 const receipt=q.enqueueStockObservation(root,{symbol:raw.stock.symbol,trigger:'push-attempt',decisionAt:raw.observedAt});
 assert.equal(receipt.reused,stage!=='interrupt');
 return receipt.id;
});
assert.equal(new Set(ids).size,2);
const link=fs.linkSync;
let calls=0;
fs.linkSync=(src,dst)=>{
 if(stage==='interrupt'&&calls===2&&dst.startsWith(root+'/attempts/'))process.kill(process.pid,'SIGKILL');
 link(src,dst);
};
q.processStockObservationQueue(root,{maxJobs:2,capture:async job=>{
 const raw=originals[ids.indexOf(job.id)];
 calls++;
 assert.equal(raw.observedAt,job.decisionAt);
 const observation=store.retainStockObservation(archive,{stock:raw.rawStock,observedAt:raw.observedAt,context:raw.context});
 assert.equal(observation.changed,stage==='interrupt');
 return {status:'captured',observation,history:{observedAt:raw.observedAt,provider:raw.stock.provider,rawHash:raw.context.rawEvidence.sha256}};
}}).then(result=>{
 assert.equal(calls,stage==='resume'?1:0);
 const state=q.readStockObservationQueue(root);
 assert.equal(state.counts.attempts,2);
 const rows=state.completed.map(r=>{
  const raw=originals[ids.indexOf(r.id)],record=store.readObservedStock(archive,r.symbol,raw.identity);
  assert.equal(record.revision,1);
  assert.deepEqual(record.stock.bars,raw.stock.bars);
  assert.equal(r.result.history.rawHash,raw.context.rawEvidence.sha256);
  assert.equal(r.result.observation.observationHash,record.observations[0].observationHash);
  return {id:r.id,symbol:r.symbol,attempts:r.attempts,bars:record.stock.bars.length,...r.result};
 });
 assert.equal(rows.length,2);
 console.log(JSON.stringify({calls,rows}));
});
"""

def verify(browser,base,password,root):
    live=Path(os.environ['FAYO_DATA_ROOT']).resolve()
    files=[next((live/folder/'observations/600884').glob('*/000001.json')) for folder in ('session36','close22')]
    devices={}
    editor,viewer,*_=local_pair(browser,base,password,devices=devices)
    marks=root/'wash-events'
    marks.write_text('')
    endpoint='/api/research/stock-observation-status?view=workload'
    def run(directory,phase):
        job=subprocess.run(['node','-e',WORKER,phase,*files],cwd=directory,capture_output=True,text=True,timeout=25)
        assert job.returncode==(-signal.SIGKILL if phase=='interrupt' else 0),(phase,job.stderr[:600])
        if job.stdout:return json.loads(job.stdout)
    checkpoints=[]
    def check(url,phase,done):
        def read(role):
            return editor.request.get(url+endpoint,headers={'Origin':url,'Authorization':'Bearer '+devices[role]}).json()
        rejected=read('view')
        assert rejected.get('locked') and 'total' not in rejected
        r=read('edit')
        assert r['ok'] and r['total']==2 and r['done']==done and r['queued']==r['due']==2-done
        assert not any(r[k] for k in ('canTrade','canNotify','triggerCertified','exactlyOnce','running','failed'))
        checkpoints.append(dict(phase=phase,done=done,pending=r['queued'],due=r['due']))
    run(root,'interrupt')
    check(base,'interrupted',1)
    restored=root/'restored'
    restored.mkdir(mode=0o700)
    shutil.copy2(root/'access.json',restored/'access.json')
    for name in ('data/stock-observation-queue','observations'):
        shutil.copytree(root/name,restored/name)
    with instance(restored,True) as (url,_):
        check(url,'restored',1)
        result=run(restored,'resume')
        check(url,'resumed',2)
        again=run(restored,'reopen')
        assert again['rows']==result['rows']
        check(url,'reopened',2)
        for width in (390,1440):
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(devices['edit'])+");localStorage.setItem('qd_role','edit')")
            page.goto(url+'/nova/index.html#/lab/sources',wait_until='domcontentloaded')
            page.get_by_role('button',name='核对队列计数').click(timeout=20000)
            expect(page.get_by_text('采集待办 0 · 已到期 0 · 运行 0 · 完成 2 · 失败 0')).to_be_visible(timeout=15000)
            page.close()
    assert not marks.read_text()
    return dict(controlledReplay=True,live=False,triggerCertified=False,viewerDenied=True,widths=[390,1440],
                checkpoints=checkpoints,resumed=result,reopenCalls=again['calls'],interrupt='SIGKILL before second attempt link')

if __name__=='__main__':main(verify)
