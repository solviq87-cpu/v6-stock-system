'use strict';

const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Module=require('node:module');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const fixtureFile=path.join(__dirname,'recommendation-delivery.test.js'),fixtureSource=fs.readFileSync(fixtureFile,'utf8');
const prefix=fixtureSource.indexOf('\ntest(');assert.ok(prefix>0);
// Reuse the original sender/queue evidence harness, without registering its tests.
const compiled=new Module(fixtureFile,module);compiled.filename=fixtureFile;compiled.paths=Module._nodeModulePaths(__dirname);
compiled._compile(fixtureSource.slice(0,prefix)+'\nmodule.exports={engine,row,at};',fixtureFile);
const original=compiled.exports,serverFile=path.join(__dirname,'../server.js'),source=fs.readFileSync(serverFile,'utf8');
function actual(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);return source.slice(a,b);}
const previewStart=source.indexOf('  let auctionPrevBusy = false;'),previewEnd=source.indexOf('\n  }, 10000);',previewStart)+'\n  }, 10000);'.length;
assert.ok(previewStart>=0&&previewEnd>previewStart);
const date='20261113',at=Date.parse('2026-11-13T09:20:45+08:00');
const settle=()=>new Promise(setImmediate);

function harness(preferences={enabled:true,mode:'custom'}){
  const e=original.engine(),c=e.c,timers=[],jobs=[];e.set(at);
  c.Date.prototype.getHours=function(){return new Date(this.getTime()+28800000).getUTCHours();};
  c.Date.prototype.getMinutes=function(){return new Date(this.getTime()+28800000).getUTCMinutes();};
  c.Date.prototype.getSeconds=function(){return new Date(this.getTime()+28800000).getUTCSeconds();};
  c.todayStr=()=>date;c.isTradeDay=()=>true;c.quoteDayOf=()=>date;
  c.cfgSetOf=()=>true;c.sentToday=(saved,day)=>saved===day;c.auctionPrevDate=null;
  c.S.config=preferences===null?{}:{investmentAssistant:readAssistantPreferences(preferences)};
  c.S.stocks=[{code:'000001',name:'来源观察',sector:'银行'}];c.S.sectors=[];
  c.S.nextplan={date:'2026-11-12',applyDate:'2026-11-13',time:'16:00',cand:100,universeN:80,missKline:20,plan:{picked:[]},relay:[]};
  c.S.auction={date,time:'09:20:45',validCount:250,strong:[],ztInfers:[],sectors:[],
    globalLeader:{leaderName:'来源观察',leaderCode:'000001',leaderPct:null,sector:'银行',sectorInflow:0,upCount:null,totalCount:null}};
  c.marketMood=()=>null;c.pickLogic=()=>'';c.AUCZT_PUSH_PROB=18;
  c.NP={formatPlan:p=>p.picked.map(row=>`${row.name}(${row.code}) 原研究条件`).join('\n')};
  c.setInterval=(fn,ms)=>{timers.push({fn,ms});return timers.length;};
  for(const name of ['extractStockCodes','auctionSendOptions','nextPlanNewsOptions','buildNextPlanMessage','boardHeight','relaySection','buildAuctionAlertMessage','auctionFrontRunNote','scanYiErAuction','buildYiErAuctionMessage'])vm.runInContext(actual(name),c);
  vm.runInContext(source.slice(previewStart,previewEnd),c,{filename:serverFile});
  const sendPrivate=c.feishuSendPrivate;c.feishuSendPrivate=(text,options)=>{jobs.push({text,options});return sendPrivate(text,options);};
  const build=kind=>kind==='nextplan'?c.buildNextPlanMessage():c.buildAuctionAlertMessage(c.S.auction,false);
  const options=(kind,message)=>kind==='nextplan'?c.nextPlanNewsOptions():c.auctionSendOptions(c.S.auction,message);
  const send=kind=>{if(kind==='preview')return timers[0].fn();const text=build(kind);return c.pushAll(text,true,options(kind,text));};
  return {...e,jobs,timers,build,options,send,preferences:patch=>{c.S.config.investmentAssistant=readAssistantPreferences(patch);},
    snapshot:kind=>kind==='nextplan'?c.S.nextplan:c.S.auction};
}
async function queued(h,kind,change){
  let release;h.c.feishuProbeSend=async(_id,_secret,text)=>{
    if(text==='占用原私密队列')return new Promise(resolve=>{release=resolve;});
    h.sends.push(text);return {ok:true};
  };
  const first=h.c.feishuSendPrivate('占用原私密队列',{});h.send(kind);assert.equal(h.jobs.length,2);
  change();release({ok:true});await first;await settle();
}

for(const value of [null,0,1])test(`actual auction summary, preview and confirmation preserve funds ${value}`,async()=>{
 const h=harness(),row=original.row({quoteAt:at-1000,receivedAt:at,ts:at,auctionPct:3,mainPct:3,mainInflow:value,auctionAmount:1e8,score:50});
 h.c.S.auction.globalLeader=null;h.c.S.auction.strong=[row];h.c.S.yierYesterday={items:[row]};h.c.probTag=()=>'';
 assert.equal(h.c.reviewedRows(h.c.S.auction.strong).length,1,'original quote review still applies');
 const texts=[h.build('auction'),h.c.buildYiErAuctionMessage(h.c.scanYiErAuction())];
 h.c.pushAll=text=>{texts.push(text);return false;}; // Capture before queue; no transport or eligibility assertion.
 h.send('preview');await settle();assert.equal(texts.length,3);
 for(const text of texts){assert.match(text,/正常股票\(000001\)/);assert.doesNotMatch(text,/m \+=|auctionFrontRunNote/);
  if(value===null){assert.match(text,/主力未知/);assert.doesNotMatch(text,/主力\+?0(?:万|元)/);}
  else if(value===1){assert.match(text,/主力\+?1元/);assert.doesNotMatch(text,/主力\+?0(?:万|元)/);}
  else assert.match(text,/主力0(?:万|元)/);
 }
});

for(const kind of ['nextplan','auction','preview']){
  test(`actual ${kind} empty-summary fallback cannot reach private transport after saved master off`,async()=>{
    const h=harness({enabled:false});h.send(kind);await settle();assert.deepEqual(h.sends,[]);
  });

  test(`actual ${kind} empty summary consumes stock category and refuses unproven personal or special modes`,async()=>{
    for(const p of [{enabled:true,categories:{stock:false}},...['holdings-only','watchlist-only','industries-only','important-opportunities','risk-only','market-summary','ai-research'].map(mode=>({enabled:true,mode,industries:['银行']}))]){
      const h=harness(p);h.c.HD.raw.items=[{code:'000001'}];h.c.fastStockWatch.read=()=>['000001'];
      h.send(kind);await settle();assert.deepEqual(h.sends,[],JSON.stringify(p));
    }
  });

  test(`actual ${kind} custom and unsaved legacy empty summaries keep the original private path`,async()=>{
    for(const preferences of [{enabled:true},null]){
      const h=harness(preferences),before=JSON.stringify(h.snapshot(kind));h.send(kind);await settle();assert.equal(h.sends.length,1);
      assert.equal(JSON.stringify(h.snapshot(kind)),before);assert.equal(h.jobs[0].options.private,true);
      assert.equal(h.jobs[0].options.recommendationRows,undefined);assert.equal(h.jobs[0].options.newsRecommendationRows,undefined);
      assert.equal(h.jobs[0].options.assistantAdmission,undefined);assert.equal(h.jobs[0].options.priority,undefined);
      if(kind==='nextplan')assert.match(h.sends[0],/今日无可操作标的/);
      else{assert.match(h.sends[0],/板块来源记载领涨（非个股推荐）/);assert.doesNotMatch(h.sends[0],/当时报价|证据ID|quoteAt/);}
    }
  });

  test(`actual queued ${kind} summary rechecks changed subscription before private I/O`,async()=>{
    for(const change of [h=>h.preferences({enabled:false}),h=>{delete h.c.S.config.investmentAssistant;}]){
      const h=harness();await queued(h,kind,()=>change(h));assert.deepEqual(h.sends,[]);assert.equal(h.quota.total,0);
    }
  });

  test(`actual queued ${kind} summary rejects replacement or mutation of its original producer snapshot`,async()=>{
    const h=harness();await queued(h,kind,()=>{if(kind==='nextplan')h.c.S.nextplan={...h.c.S.nextplan,cand:999};else h.c.S.auction.globalLeader.leaderName='变更来源';});
    assert.deepEqual(h.sends,[]);assert.equal(h.quota.total,0);
  });
}

test('next-plan and auction options bind saved status before pushAll, not only when dequeued',async()=>{
  for(const kind of ['nextplan','auction']){
    const h=harness(),body=h.build(kind),options=h.options(kind,body);delete h.c.S.config.investmentAssistant;
    h.c.pushAll(body,true,options);await settle();assert.deepEqual(h.sends,[]);
  }
});

test('auction source-record sector content consumes its real sector category without inventing stock quotes',async()=>{
  for(const kind of ['auction','preview']){
    const h=harness({enabled:true,categories:{sector:false}});h.send(kind);await settle();assert.deepEqual(h.sends,[]);
  }
});

test('an unchanged original auction source record does not acquire a fabricated fifteen-second quote expiry',async()=>{
  const h=harness();await queued(h,'auction',()=>h.set(at+180000));assert.equal(h.sends.length,1);
  assert.match(h.sends[0],/非个股推荐/);assert.equal(h.jobs[1].options.recommendationRows,undefined);
});

test('existing nonempty recommendation and news branches still use their original evidence',async()=>{
  for(const kind of ['nextplan','auction']){
    const h=harness();h.set(original.at);const row=original.row({sector:'银行',auctionPct:1,mainInflow:1e8});
    if(kind==='nextplan')h.c.S.nextplan.plan.picked=[row];else h.c.S.auction.strong=[row];
    const body=h.build(kind),options=h.options(kind,body);
    assert.equal(typeof options.beforeSend,'undefined','the original nonempty branch must remain unchanged');
    assert.equal(options.newsRecommendationRows.length,1);
    if(kind==='auction')assert.equal(options.recommendationRows.length,1);
    h.c.newsEvidenceCurrent=()=>({unknown:true,latest:new Map()});
    assert.equal(h.c.pushAll(body,true,options),false);await settle();assert.deepEqual(h.sends,[]);
  }
});

test('preview preserves its original window and an unknown private result keeps the daily lock and quota',async()=>{
  const h=harness();assert.deepEqual(h.timers.map(timer=>timer.ms),[10000]);let attempts=0;
  h.c.feishuProbeSend=async()=>{attempts++;return {ok:false,msg:'ETIMEDOUT'};};
  h.set(at-60000);h.send('preview');await settle();assert.equal(attempts,0);
  h.set(at);h.send('preview');await settle();assert.equal(attempts,1);assert.equal(h.c.auctionPrevDate,date);assert.equal(h.quota.total,1);
  h.send('preview');await settle();assert.equal(attempts,1);assert.equal(h.c.auctionPrevDate,date);assert.deepEqual(h.releases,[]);
});

for(const kind of ['nextplan','auction','preview'])test(`initial ${kind} private veto precedes editor SSE and push-attempt capture`,async()=>{
  const h=harness({enabled:false}),events=[],captures=[];
  h.c.sseSendEdit=(...args)=>events.push(args);h.c.process.env.V6_AUTO_STOCK_OBSERVATIONS='1';
  h.c.queuePushedStockObservations=(...args)=>captures.push(args);
  h.send(kind);await settle();assert.deepEqual(h.sends,[]);assert.deepEqual(events,[]);assert.deepEqual(captures,[]);assert.equal(h.quota.total,0);
});
