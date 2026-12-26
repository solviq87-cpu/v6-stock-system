'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),cp=require('node:child_process')
const dir=process.env.V6_MARKET_REQUEST_STATE_DIR=fs.mkdtempSync(path.join(os.tmpdir(),'rates-'))
const mod=require(path.resolve('src/core/market-request-governor.js')).marketRequests
const {backoffStats}=require(path.resolve('em.js'))
const names=['push2.eastmoney.com','qt.gtimg.cn','vip.stock.finance.sina.com.cn','d.10jqka.com.cn']
const runs={},report={sha:cp.execFileSync('git',['rev-parse','HEAD']).toString().trim(),start:new Date(),scope:'Linux private net namespace, synthetic status only. Supplier HTTP requests 0. Governor instance and em.backoffStats() from checkout.',runs}
async function test(host,i){
 const url='https://'+host
 const family=mod.measure(url).provider
 const logs=runs[family]=[]
 const pattern=[[200,503,503,200],[200,200,503,200],[503,200,200,503],[200,503,200,200]][i]
 let success=0,consecutive=0,n=0
 for(const status of pattern){
  const row={submit:Date.now(),status};logs.push(row)
  try{await mod.run(url,h=>{
    row.begin=h.start('node-https')
    h.response(status);h.endWire();row.end=Date.now()
    if(status!==200)throw Object.assign(Error('simulated'),{status})
    return true
   })
   consecutive=0;success++;row.ok=true
  }catch(err){row.ok=false;consecutive++;row.error=err.code||err.message}
  assert.equal(row.ok,status===200)
  let {measurement:m,cooldownUntil}=backoffStats().marketRequests.find(r=>r.provider===family)
  n++
  Object.assign(row,{cut:Date.now(),cooldownUntil,seen:m.starts,actual:m.recent,independent:{count:n,completed:success,completionPct:Math.round(success*10000/n)/100,consecutiveFailures:consecutive}})
  for(const [k,v] of Object.entries(row.independent))assert.equal(m.recent[k],v,family+' '+k)
  assert.equal(m.starts.count,n);assert(m.starts.complete)
  if(n>1)row.interval=row.begin-logs[n-2].begin
 }
}
Promise.allSettled(names.map(test)).then(all=>{
 report.end=new Date()
 report.fail=all.filter(z=>z.status==='rejected').map(z=>String(z.reason.stack))
 console.log(JSON.stringify(report,null,2));fs.rmSync(dir,{recursive:true,force:true});process.exitCode=report.fail.length?1:0
})
