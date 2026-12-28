"""SYS10. Fault a private replay, preserving original observation times and supplier data."""
import os,json,subprocess
from pathlib import Path
from verify_brief58 import main,local_pair
from playwright.sync_api import expect

worker=r"""
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const [root,original,stage]=process.argv.slice(1);
const queue=require('./src/core/stock-observation-queue'),store=require('./src/core/stock-observation-store');
const archive=path.join(root,'observations'),dir=path.join(root,'data','stock-observation-queue');
const raw=JSON.parse(fs.readFileSync(original)),symbol=raw.stock.symbol;
const intent={symbol,trigger:'push-attempt',decisionAt:raw.observedAt};
const receipt=queue.enqueueStockObservation(dir,intent);
assert.equal(receipt.reused,stage!=='observation');
const link=fs.linkSync;
fs.linkSync=(from,to)=>{
 link(from,to);
 if(stage==='observation'&&to.startsWith(archive+'/'))process.exit(71);
 if(stage==='attempt'&&to.startsWith(dir+'/attempts/'))process.exit(72);
};
let calls=0;
queue.processStockObservationQueue(dir,{capture:async job=>{
 calls++;
 assert.equal(job.symbol,symbol);
 const observation=store.retainStockObservation(archive,{stock:raw.rawStock,context:raw.context,observedAt:raw.observedAt});
 assert.equal(observation.changed,false);
 return {status:'captured',observation,history:{provider:raw.stock.provider,observedAt:raw.observedAt,rawHash:raw.context.rawEvidence.sha256}};
}}).then(result=>{
 assert.equal(stage,'recover');
 assert.equal(calls,0);
 const read=store.readObservedStock(archive,symbol,raw.identity);
 assert.equal(read.revision,1);
 assert.deepEqual(read.stock.bars,raw.stock.bars);
 const state=queue.readStockObservationQueue(dir),row=state.completed[0];
 assert.equal(state.counts.attempts,1);
 assert.equal(row.result.observation.observationHash,read.observations[0].observationHash);
 assert.equal(row.result.history.observedAt,raw.observedAt);
 console.log(JSON.stringify({symbol,observedAt:raw.observedAt,bars:read.stock.bars.length,restartCaptures:calls,attempts:row.attempts,
 revision:read.revision,historyHash:row.result.history.rawHash,observationHash:row.result.observation.observationHash}));
});
"""
def verify(browser,base,password,root):
    source,=(Path(os.environ['FAYO_DATA_ROOT'])/'ob36/observations/600519').glob('*/000001.json')
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    marks=root/'wash-events'
    marks.write_text('')
    endpoint=base+'/api/research/stock-observation-status?view=workload'
    denied=editor.request.get(endpoint,headers=dict(origin,Authorization='Bearer '+visitor)).json()
    assert denied.get('locked') and 'total' not in denied
    checkpoints=[]
    for phase,rc in [('observation',71),('attempt',72),('recover',0)]:
        job=subprocess.run(['node','-e',worker,str(root),str(source),phase],cwd=root,capture_output=True,text=True,timeout=20)
        assert job.returncode==rc,(phase,job.returncode,job.stderr[:700])
        receipt=editor.request.get(endpoint,headers=headers).json()
        assert receipt['ok'] and receipt['total']==1 and not receipt['triggerCertified'] and not receipt['canNotify']
        assert receipt['queued']==int(rc==71) and receipt['done']==int(rc!=71)
        checkpoints.append(dict(phase=phase,exit=rc,pending=receipt['queued'],completed=receipt['done']))
    result=json.loads(job.stdout)
    for width in [390,1440]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/sources',wait_until='domcontentloaded')
        page.get_by_role('button',name='核对队列计数').click(timeout=20000)
        expect(page.get_by_text('采集待办 0 · 运行 0 · 完成 1 · 失败 0')).to_be_visible(timeout=15000)
        page.close()
    assert not marks.read_text()
    return dict(controlledReplay=True,live=False,originalTrigger='manual-research',queueTriggerCertified=False,notifications=0,
        results=result,checkpoints=checkpoints,widths=[390,1440],viewerDenied=True)
if __name__=='__main__':main(verify)
