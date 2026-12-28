const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm');
const {noticeView,hasDueWebNotices,syncNoticeSchedule,tickWebNotices}=require('../src/research/shortline/web-notices.mjs');
const {settingsAt}=require('../public/nova/shortline/settings.mjs');
const {noticeList}=require('../public/nova/shortline/web-notices.mjs');
const day='2024-01-23',now=Date.parse(day+'T16:00:01+08:00'),url='https://fcm.googleapis.com/fcm/send/FakeTestEndpointForUnitTests';
const initial=()=>({scope:'live',settingsHistory:[{version:1,effectiveAt:'2024-01-01T00:00:00Z',config:{...settingsAt({}),dailyReviewTime:'16:00'}}]});
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-notice-')),dir=path.join(root,'books','book-1000000000000000');
 fs.mkdirSync(dir,{recursive:true,mode:0o700});t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 return {root,dir,state:initial(),book:'book-1000000000000000',primary:true,tradingDay:true,day,now};
}
test('inactive or demo schedules, replicas, nontrading days and early times do not create a notification',async t=>{
 const x=fixture(t);
 assert.equal(hasDueWebNotices(x),false);syncNoticeSchedule(x);assert.equal(hasDueWebNotices(x),true);
 for(const overrides of [{primary:false},{tradingDay:false},{isPrimary:()=>false},{book:'demo'},{day:'2024-01-22'},{now:now-60000}]){
  assert.deepEqual(await tickWebNotices({...x,...overrides}),{sent:0,generated:0});
 }
 assert.equal(noticeView(x).notices.length,0);
 x.state.settingsHistory[0].config.dailyReviewTime='';syncNoticeSchedule(x);assert.equal(hasDueWebNotices(x),false);
 assert.deepEqual(await tickWebNotices(x),{sent:0,generated:0});
});
test('due research review is a durable account-local inbox without devices; resuming a process does not repeat the day',async t=>{
 const x=fixture(t);syncNoticeSchedule(x);
 const result=await tickWebNotices({...x,sendPush:()=>assert.fail('no authorized device')});assert.equal(result.sent,0);assert.equal(result.generated,1);assert.deepEqual(result.messages.map(n=>n.type),['review']);
 assert.equal(hasDueWebNotices(x),false);let inbox=noticeView(x);
 assert.equal(inbox.notices[0].day,day);assert.equal(inbox.devices,0);assert.ok(inbox.notices[0].text);
 assert.deepEqual(await tickWebNotices({...x}),{sent:0,generated:0});
 assert.equal(noticeView({...x,dir:x.root,book:'main'}).notices.length,0);
 x.state.ledgerStartAt=now+1;assert.equal(noticeView(x).notices.length,0);
});
test('retired background subscriptions cannot be created; inbox markup remains escaped',()=>{
 const module=require('../src/research/shortline/web-notices.mjs');
 assert.equal(module.noticeDeviceAction,undefined);
 assert.equal(module.vapidHeaders,undefined);
 const markup=noticeList([{title:'<img>',text:'<script>unsafe</script>',deliveryAttempts:[]}]);
 assert.doesNotMatch(markup,/<script>|<img>/);
});
test('matching consecutive-month risk becomes an account inbox item with its costs and support, once per warning period',async t=>{
 const x=fixture(t),date='2024-04-18',instant=Date.parse(date+'T16:00:01+08:00');
 x.state.trades=[];
 for(const [m,pnls] of Object.entries({'01':[4,4,4,4,-1],'02':[3,3,3,-2,-2],'03':[2,2,-4,-4,-4]})){
  pnls.forEach((pnl,i)=>{const d='2024-'+m+'-10';
   x.state.trades.push({id:d+'/'+i,date:d,exitDate:d,name:'样本',code:'600000',entryTime:d+'T09:35',exitTime:d+'T14:00',createdAt:d+'T07:00:00Z',pnl,factors:['题材承接'],trend:'震荡',strategy:'龙头',snapshotVerified:true});
  });
 }
 await tickWebNotices({...x,day:date,now:instant,sendPush:()=>assert.fail()});
 const risk=noticeView(x).notices.filter(n=>n.type==='risk');assert.equal(risk.length,1);assert.match(risk[0].text,/2024-03 5 笔/);
 await tickWebNotices({...x,day:'2024-04-19',now:instant+86400000,sendPush:()=>assert.fail()});
 assert.equal(noticeView(x).notices.filter(n=>n.type==='risk').length,1);
});
test('archive reset epoch hides stale bodies and suppresses writes when snapshot guard becomes stale',async t=>{
 const x=fixture(t);syncNoticeSchedule(x);
 const stale=await tickWebNotices({...x,isCurrent:()=>false,sendPush:()=>assert.fail('stale')});assert.equal(stale.generated,0);
 const statuses=[true,true,false];await tickWebNotices({...x,isCurrent:()=>statuses.shift()??false,sendPush:()=>assert.fail('stale')});
 assert.equal(noticeView(x).notices.length,0);
 await tickWebNotices({...x,sendPush:async()=>503});
 x.state.ledgerStartAt=now+1;assert.equal(noticeView(x).notices.length,0);
 await tickWebNotices({...x,now:now+1000,sendPush:async()=>200});
 assert.ok(noticeView(x).notices.every(n=>n.createdAt>=x.state.ledgerStartAt));
});

test('old device pending attempts stay inert across restarts and are never mutated',async t=>{
 const x=fixture(t);
 const file=path.join(x.dir,'research-notices-v1.json');
 const devices=['web-push','bark'].map(channel=>({channel,id:crypto.randomUUID(),enabledAt:now-1000,
   key:'fixture-secret',endpoint:url,pending:{day,types:['risk'],attempts:1,at:now-10}}));
 fs.writeFileSync(file,JSON.stringify({notices:[],devices,checkedDay:''}),{mode:0o600});
 const deny=()=>assert.fail('retired transport called');
 const batch=await tickWebNotices({...x,sendPush:deny,sendBark:deny});
 assert.equal(batch.messages.length,1);
 assert.deepEqual(await tickWebNotices({...x,sendPush:deny,sendBark:deny}),{sent:0,generated:0});
 assert.deepEqual(JSON.parse(fs.readFileSync(file)).devices,devices);
 assert.doesNotMatch(JSON.stringify(noticeView(x)),/fixture-secret|FakeTestEndpoint/);
});
test('attempts are projected only onto the original account, notice, day and ledger epoch',async t=>{
 const x=fixture(t),clock=t.mock.method(Date,'now',()=>now-1000);
 clock.mock.mockImplementation(()=>now+1000);
 await tickWebNotices({...x,sendPush:async()=>201});
 const file=path.join(x.dir,'research-notices-v1.json');
 const data=JSON.parse(fs.readFileSync(file)),n=data.notices[0],receipt={attemptId:crypto.randomUUID(),day,attemptedAt:now,
   recordedAt:now+1,status:201,disposition:'gateway-response',noticeIds:[n.id]};
 data.devices=[{enabledAt:now-1000,id:crypto.randomUUID(),gatewayAttempts:[receipt]}];
 fs.writeFileSync(file,JSON.stringify(data));
 const {deliveryAttempts}=noticeView(x).notices[0];
 assert.equal(deliveryAttempts[0].gatewayStatus,'accepted');assert.equal(deliveryAttempts[0].receiverConfirmed,false);
 const ids=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()];
 data.expiredDeviceAttempts=[
   {...receipt,attemptId:ids[0],noticeIds:['different-notice']},
   {...receipt,attemptId:ids[1],day:'2024-01-22'},
   {...receipt,attemptId:ids[2],endpoint:url,key:'fixture-secret',rawBody:'fixture-sensitive'}
 ];
 data.notices.push({...n,id:'later-notice',createdAt:n.createdAt+1});
 fs.writeFileSync(file,JSON.stringify(data));
 const result=noticeView(x),bound=result.notices.find(r=>r.id===n.id).deliveryAttempts;
 assert.deepEqual(result.notices.find(r=>r.id==='later-notice').deliveryAttempts,[]);
 assert.deepEqual(bound.map(r=>r.attemptId),[receipt.attemptId,ids[2]]);
 assert.equal(bound[1].channel,null);
 assert.deepEqual(Object.keys(bound[1]).sort(),['attemptId','attemptedAt','channel','gatewayStatus','gatewayStatusCode','readConfirmed','receiverConfirmed','recordedAt'].sort());
 assert.doesNotMatch(JSON.stringify(result),/fixture-sensitive|fixture-secret|FakeTestEndpointForUnitTests/);
 assert.equal(noticeView({...x,dir:x.root}).notices.length,0);
 assert.equal(noticeView({...x,book:'demo'}).notices.length,0);
 assert.ok(noticeView({...x,state:{...x.state,ledgerStartAt:now-100}}).notices.every(r=>!r.deliveryAttempts.length));
});

test('a full research inbox is not overwritten with unreadable data or used to resend an old notice',async t=>{
 const x=fixture(t),file=path.join(x.dir,'research-notices-v1.json');
 syncNoticeSchedule(x);
 const data={notices:[],devices:[],checkedDay:'',legacyEvidence:''};
 data.legacyEvidence='a'.repeat(2*1024*1024-Buffer.byteLength(JSON.stringify(data))-4);
 const old=JSON.stringify(data);fs.writeFileSync(file,old,{mode:0o600});
 await assert.rejects(tickWebNotices(x),/原件保留/);
 assert.equal(fs.readFileSync(file,'utf8'),old);assert.deepEqual(noticeView(x).notices,[]);
});

test('archived inbox projections never expose retired credentials and leave receipt bytes unchanged',t=>{
 const x=fixture(t),file=path.join(x.dir,'research-notices-v1.json');
 const marker=crypto.randomBytes(16).toString('hex');
 const hook=new URL('/open-apis/bot/v2/hook/'+marker,'https://open.feishu.cn').href;
 const old=JSON.stringify({devices:[{id:hook,enabledAt:now-1,endpoint:url,
   lastGatewayReceipt:{day,attemptedAt:now,recordedAt:now,status:429,attemptId:marker,disposition:'gateway-response'}}],
   notices:[{id:'review/'+day,type:'review',title:hook,text:'签名密钥='+marker,day,createdAt:now,
     raw:marker,endpoint:url,reviewAuthority:{allowed:false,configured:true,revision:2,private:marker}}]});
 fs.writeFileSync(file,old,{mode:0o600});
 const result=noticeView(x);
 assert.equal(result.deliveryEvidence[0].gatewayStatus,'rejected');
 assert.deepEqual(result.notices[0].reviewAuthority,{allowed:false,configured:true,revision:2});
 assert.equal(JSON.stringify(result).includes(marker),false);
 assert.equal(JSON.stringify(result).includes(url),false);
 assert.equal(fs.readFileSync(file,'utf8'),old);
});
