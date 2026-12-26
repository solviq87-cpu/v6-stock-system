'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),serverRequire=require('node:module').createRequire(path.join(root,'server.js'));
const source=fs.readFileSync(process.env.V6_ASSISTANT_PAPER_SERVER||path.join(root,'server.js'),'utf8');
const {createPaperApplicationService}=serverRequire('./src/core/paper-application-service');
const {readAssistantPreferences}=serverRequire('./src/core/investment-assistant-preferences');
const originalAt=Date.parse('2026-11-30T10:00:00+08:00');
function harness(t,preferences={enabled:true}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-paper-producer-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const file=path.join(dir,'pool.json');let now=originalAt;
  const app=createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:day=>day==='2026-11-30'}});
  app.adoptLegacy({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]});
  app.submit({orderId:'receipt-buy',symbol:'600000',side:'buy',quantity:100,limitPrice:11,tradeDate:'2026-11-30'});
  app.fill('receipt-buy','receipt-fill',{symbol:'600000',tradeDate:'2026-11-30',timestamp:now-1000,quoteAt:now-1000,receivedAt:now-500,
    source:'simulated',quoteSource:'fixture-provider',suspended:false,tradable:true,volumeUnit:'shares',volume:10000,price:10,lowerLimit:9,upperLimit:11});
  const sent=[],timers=[],logs=[];
  class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
  const c={S:{config:preferences===undefined?{}:{investmentAssistant:readAssistantPreferences(preferences)}},
    _paperAuthority:{pool:app},_paperAuthorityRevision:{pool:app.read().revision},
    PAPER_PUSH:{buf:[],timer:null,lastSent:0},PAPER_PUSH_GAP:300000,PAPER_PUSH_WAIT:90000,
    Date:Clock,require:serverRequire,console:{error(){}},userConfigStore:{verify:()=>1},
    pushLog:(...a)=>logs.push(a),isReplica:()=>false,
    setTimeout:fn=>{timers.push(fn);return timers.length;},
    pushAll:(text,force,opt)=>{sent.push({text,force,opt});return true;}};
  const marker='let _assistantPaperDigest=null;';
  const a=source.includes(marker)?source.indexOf(marker):source.indexOf('function pushPaperDigest(');
  const b=source.indexOf('// Every business, recovery and security notification',a);assert.ok(a>=0&&b>a);
  vm.runInNewContext(source.slice(a,b),c);
  return {c,app,file,sent,logs,queue:()=>c.pushPaperDigest('【买入】原模拟账户 600000 100股 @ 10元',
    {accountKey:'pool',side:'buy',codes:['600000']}),flush:()=>{const fn=timers.shift();if(fn)fn();},
    advance:ms=>{now+=ms;},preferences:patch=>{c.S.config.investmentAssistant=readAssistantPreferences(patch);}};
}
test('original paper producer honors an explicitly disabled assistant',t=>{
  const f=harness(t,{enabled:false});f.queue();f.flush();assert.equal(f.sent.length,0);
});
test('original paper producer honors the portfolio category',t=>{
  const f=harness(t,{enabled:true,categories:{portfolio:false}});f.queue();f.flush();assert.equal(f.sent.length,0);
});
test('original paper producer does not treat ordinary fills as risk-only alerts',t=>{
  const f=harness(t,{enabled:true,mode:'risk-only'});f.queue();f.flush();assert.equal(f.sent.length,0);
});
test('original paper producer rechecks settings after the original transport queues the body',t=>{
  const f=harness(t);f.queue();f.flush();assert.equal(f.sent.length,1);
  assert.equal(typeof f.sent[0].opt.beforeSend,'function');
  f.preferences({enabled:true,categories:{portfolio:false}});assert.equal(f.sent[0].opt.beforeSend().ok,false);
});
test('original paper producer rejects a reset account before a queued receipt leaves',t=>{
  const f=harness(t);f.queue();f.flush();assert.equal(f.sent.length,1);
  assert.equal(typeof f.sent[0].opt.beforeSend,'function');
  f.app.saveLegacy({initial:100000,cash:100000,realized:0,enabled:true,positions:{},trades:[]},f.app.read().revision,{action:'reset'});
  assert.equal(f.sent[0].opt.beforeSend().ok,false);
});
test('original paper producer rejects an unreadable original account before aggregation',t=>{
  const f=harness(t);f.queue();fs.writeFileSync(f.file,'broken');f.flush();assert.equal(f.sent.length,0);
});
test('original paper producer does not accept text without a committed event reference',t=>{
  const f=harness(t);f.c.pushPaperDigest('【买入】600000 100股 @ 10元');f.flush();assert.equal(f.sent.length,0);
});
test('original paper producer refuses a substituted account revision at capture',t=>{
  const f=harness(t);f.c._paperAuthorityRevision.pool--;f.queue();f.flush();assert.equal(f.sent.length,0);
});
test('paper receipt keeps original trade clocks and private routing without changing the account',t=>{
  const f=harness(t),before=fs.readFileSync(f.file);f.queue();
  const envelope=f.c.PAPER_PUSH.buf[0];assert.ok(Object.isFrozen(envelope));
  assert.equal(envelope.refs[0].eventId,'receipt-fill');assert.equal(envelope.refs[0].executedAt,originalAt);
  assert.equal(envelope.refs[0].quoteAt,originalAt-1000);assert.equal(envelope.refs[0].receivedAt,originalAt-500);
  f.advance(90000);f.flush();assert.equal(f.sent.length,1);assert.equal(f.sent[0].opt.private,true);assert.equal(f.sent[0].opt.sseEdit,true);
  assert.match(f.sent[0].text,/10:00:00/);assert.equal(f.sent[0].opt.beforeSend().ok,true);
  assert.deepEqual(fs.readFileSync(f.file),before);
});
test('later valid account revisions preserve the original receipt and its same event reference',t=>{
  const f=harness(t);f.queue();f.flush();
  f.app.submit({orderId:'later-order',symbol:'600001',side:'buy',quantity:100,limitPrice:11,tradeDate:'2026-11-30'});
  assert.equal(f.sent[0].opt.beforeSend().ok,true);assert.equal(f.app.read().account.events.length,1);
});
test('a queued receipt never treats removal of saved settings as a legacy opt-in',t=>{
  const f=harness(t);f.queue();f.flush();assert.equal(f.sent.length,1);
  delete f.c.S.config.investmentAssistant;assert.equal(f.sent[0].opt.beforeSend().ok,false);
});
test('an original user without saved assistant preferences retains the private receipt flow',t=>{
  const f=harness(t);delete f.c.S.config.investmentAssistant;f.queue();f.flush();assert.equal(f.sent.length,1);
  assert.equal(f.sent[0].opt.beforeSend().ok,true);assert.equal(f.sent[0].opt.private,true);
});
