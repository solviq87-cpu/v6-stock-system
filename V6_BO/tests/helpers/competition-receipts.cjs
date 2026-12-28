'use strict';
// Isolated contract inputs to the real four-system aggregation. These
// versions and choices are synthetic, never an original market observation.
const {buildWorkspaceDecision}=require('../../src/core/research-workspace-decision');
const {SYSTEMS}=require('../../src/core/independent-strategy-attribution');
const {at,fixture,dates}=require('./research-workspace-fixtures');
function observation(index){
 const input=fixture({index}),date=dates[index];
 input.linkage={sameMarketTradeDate:true,tradeDate:date,marketTradeDate:date,indices:{shanghaiChangePct:0}};
 input.evidenceBundle.marketContext={indices:{source:'eastmoney',retrievedAt:input.asOf-500}};
 const {schemaVersion,researchOnly,canTrade,canNotify,productionWeightsChanged,asOf,symbol,provider,tradeDate,
  priceBasis,observationHash,regime,regimeEvidence,bars,tradeDates}=buildWorkspaceDecision(input);
 return {schemaVersion,researchOnly,canTrade,canNotify,productionWeightsChanged,asOf,symbol,provider,tradeDate,
  priceBasis,observationHash,regime,regimeEvidence,bars,tradeDates,
  systems:SYSTEMS.map((id,i)=>({id,version:id+'-v1',verdict:i%2?'fail':'pass'}))};
}
async function checkCompetition(browser){
 const assert=require('node:assert/strict'),path=require('node:path');
 const {createFixture}=require('./v6-studio-fixture'),store=require('../../src/core/research-workspace-store');
 const checks=[],external=[],writes=[],errors=[];
 for(const width of [1440,390]){
  const app=await createFixture({count:1}),origin='http://127.0.0.1:'+app.port;
  const root=path.join(app.tmp,'data','research-workspace');
  const append=(index,record)=>store.appendEvent(root,'analysis',record,{requestId:'isolated_competition_'+index,now:at(index)});
  try{
   for(const index of [70,140])append(index,observation(index));
   const touch=width===390,activate=el=>touch?el.tap():el.click();
   const context=await browser.newContext({viewport:{width,height:900},isMobile:touch,hasTouch:touch,timezoneId:'UTC',serviceWorkers:'block'});
   try{
    await context.route('**/*',route=>{
     const req=route.request(),u=new URL(req.url());
     if(u.origin!==origin){external.push(u.origin);return route.abort();}
     if(!['GET','HEAD'].includes(req.method())){writes.push(u.pathname);return route.abort();}
     return route.continue();
    });
    await context.addInitScript(token=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');},app.token);
    const page=await context.newPage();page.setDefaultTimeout(25000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'/nova/index.html#/lab/evolution');
    const panel=page.locator('[data-testid="evolution-workbench"]'),room=panel.locator('[data-competition-scope]');
    await room.waitFor();
    async function evidence(){
     for(const [i,id]of SYSTEMS.entries()){
      await room.getByLabel('原体系').selectOption(id);
      const facts=(await room.innerText()).replace(/\s+/g,' ');
      assert.ok(facts.includes(id+'-v1'));assert.match(facts,/1 个共同样本/);
      assert.match(facts,i%2?/通过 0 \/ 1（0.00%）/:/通过 1 \/ 1（100.00%）/);
      assert.doesNotMatch(facts,/真实胜率|实盘排名/);
     }
     assert.equal(await room.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
    }
    const query=async cutoff=>{
     const response=page.waitForResponse(r=>{
      const u=new URL(r.url());
      return u.pathname==='/api/research/evolution'&&u.searchParams.get('horizon')==='5'&&
       (cutoff?Number(u.searchParams.get('asOf'))===cutoff:!u.searchParams.has('asOf'));
     });
     if(cutoff)await panel.getByLabel('历史时点（北京时间）',{exact:true}).fill(new Date(cutoff+28800000).toISOString().slice(0,16));
     await activate(panel.getByRole('button',{name:'刷新证据',exact:true}));
     const r=(await(await response).json()).result.statistics.competition;
     assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
     assert.equal(r.denominator.reconciled,true);return r;
    };
    await evidence();checks.push({width,phase:'original',systems:4});
    const correction=observation(141);
    correction.bars[76].firstKnownAt=at(141)+1;
    append(141,correction);
    const before=store.readEvents(root),latest=await query();
    assert.equal(latest.commonSamples,0);
    await panel.getByText(/四策略缺少同版本/).first().waitFor();
    assert.equal(await room.count(),0);checks.push({width,phase:'late-correction',common:0});
    const earlier=await query(at(140));
    assert.equal(earlier.commonSamples,1);await room.waitFor();await evidence();
    assert.deepEqual(store.readEvents(root),before);
    checks.push({width,phase:'historical',systems:4});
   }finally{await context.close();}
  }finally{await app.close();}
 }
 assert.deepEqual(writes,[]);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 return {checks,writes,external,errors,unchanged:true};
}
module.exports={observation,checkCompetition};
