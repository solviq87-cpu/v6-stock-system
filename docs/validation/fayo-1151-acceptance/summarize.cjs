'use strict';
// Only summarizes the saved observations. It does not contact an application.
const fs=require('node:fs'),assert=require('node:assert/strict');
const read=k=>JSON.parse(fs.readFileSync(__dirname+'/timings/'+k+'.json'));
const pct=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.ceil(a.length*p)-1];
const q=a=>{assert(a.length&&a.every(Number.isFinite));return pct(a,.5)+' / '+pct(a,.95)};
const engines=['chromium','webkit'];
const text=[];
function table(name,headers,rows){
 text.push('## '+name,'','| '+headers.join(' | ')+' |','|'+headers.map(()=>'---').join('|')+'|',...rows.map(r=>'| '+r.join(' | ')+' |'),'');
}
text.push('# 实际计时与异常复核','','统一候选 b2704df11009c71d2f2a99e7f50339cf87352e5b。表格为毫秒，斜线分隔 P50 与 P95，均按最近秩取值。样本少于 20 时 P95 即最大值。样本为本机隔离数据，源龄也由输入指定。各阶段分别取分位数，不能直接相加。','','原始明细在 [timings](timings/)。4 核共享 Linux 环境，有并发负载。Playwright Chromium 156 和 WebKit 26.5 模拟，未模拟运营商、真机 GPU 或公网。只平移交易日墙钟，性能实测采用单调时钟和浏览器 Performance API。','');
const cold=[],updates=[],clicks=[],patches=[],cache=[];
for(const e of engines){
 const boot=read('cold-'+e),ticks=read('updates-'+e);
 for(const w of [390,1280]){
  const rows=boot.filter(x=>x.width===w),id=e+' '+w;
  assert.equal(rows.length,7);
  for(const [i,r] of rows.entries()){
   assert.equal(+r.index,3250+i);assert(!r.errors.length&&!r.blocked.length);
  }
  cold.push([id,rows.length,q(rows.map(r=>r.interactive)),q(rows.map(r=>r.firstIndex)),q(rows.map(r=>r.afterState)),q(rows.map(r=>r.http.length)),rows.filter(r=>r.firstClick).length,rows.filter(r=>r.opened).length]);
  const s=ticks.filter(x=>x.width===w);
  assert.equal(s.length,10);assert(s.every(x=>!x.failure&&Number(x.current)===x.base));
  updates.push([id+' 指数',s.length,q(s.map(r=>r.ackToStateRequest)),q(s.map(r=>r.timing.requestToEnd)),q(s.map(r=>r.timing.endToFrame)),q(s.map(r=>r.elapsed)),s.filter(r=>r.elapsed<=1000).length]);
 }
 const j=read('journey-'+e+'-'+(e==='chromium'?390:1280));
 assert.equal(new Set(j.cards.map(v=>v.id)).size,40);
 assert.equal(new Set(j.hubs.map(v=>v.hub)).size,9);
 assert.equal(j.pools.length,66);
 assert(j.cards.every(c=>c.dom.visible)&&j.pools.every(t=>t.ariaSelected==='true')&&!j.errors.length&&!j.blocked.length);
 const valid=j.charts.filter(r=>r.candles),empty=j.charts.filter(r=>!r.candles);
 clicks.push([e+' '+j.width,q(j.cards.map(r=>r.elapsed)),q(j.pools.map(r=>r.elapsed)),q(j.stocks.map(r=>r.search)),q(j.stocks.map(r=>r.detail)),q(j.stocks.map(r=>r.chart)),q(valid.map(r=>r.elapsed))+' ('+valid.length+')',q(empty.map(r=>r.elapsed))+' ('+empty.length+')']);
 const sw=read('upgrade-'+e);
 assert(sw.checks.every(r=>r.current&&r.cached)&&sw.fromReload===sw.local&&sw.controlled);
 assert(!sw.afterReload.api.length&&!sw.privateCached&&!sw.offline.ok&&sw.recovered===200);
 cache.push([e,sw.checks.length,sw.upgradeMs,sw.reloadMs,q(sw.cacheReadMs),sw.afterReload.entries,sw.offline.status||sw.offline.networkError]);
 const layout=read('layout-'+e);
 assert.equal(layout.length,14);
 for(const l of layout){
  assert(!l.errors.length&&!l.blocked.length&&!l.home.covered.length&&!l.home.internal.length&&!l.home.overflow&&!l.chart.overflow&&!l.nova.overflow);
  assert(l.opened&&l.chart.kb==='0px'&&l.chart.axisPx>=11.9);
  for(const key of ['title','favorite','status','decision','cells'])assert(!l.nova[key].clipped);
 }
 const race=read('race-'+e).tests;
 assert.equal(race[0].after.code,'600001');assert.equal(race[0].after.price,'10.41');
 assert.equal(race[1].period,'month');assert.equal(race[2].view,'view-home');
 assert(race.slice(3,8).every(t=>t.requests.filter(r=>r==='/api/state').length===1));
 assert(race.slice(4,7).every(t=>t.shown.stamp.includes('已过期')));
 assert.equal(race[7].shown.price,'3404.00');assert.equal(race[8].next.price,'3451.00');
 const ab=read('diagnostics-'+e);
 for(const lag of [...new Set(ab.map(r=>r.lag))]){
  const t=ab.filter(r=>r.lag===lag),before=t.filter(v=>!v.testPatch),after=t.filter(v=>v.testPatch);
  assert(t.every(r=>r.requests===1&&!r.errors.length&&!r.blocked.length&&r.list>0));
  patches.push([e,lag<0?'503':lag,before.length,q(before.map(r=>r.firstAction)),q(after.map(r=>r.firstAction)),q(before.map(r=>r.waitAfterState)),q(after.map(r=>r.waitAfterState)),after[0].diag]);
 }
}
const focus=read('focus-chromium').rows;
updates.push(['chromium 390 重点股',focus.length,...['requestMs','httpMs','renderMs','ms'].map(k=>q(focus.map(r=>r[k]))),focus.filter(r=>r.ms<=1000).length]);
table('新浏览器上下文的首次显示',['入口','次数','可点击','首笔指数','状态返回后等待','API 数量','首次打开','含重试打开'],cold);
text.push('同一浏览器进程下每次使用新上下文，关闭浏览器缓存及 SW。390 走 /m，1280 走 /。以 booting 消失、按钮中心命中测试成功和可见指数为准，另外点击验证刷新抽屉。两者同帧出现不能证明真实盘中报价有效。','');
table('后台写入到卡片刷新',['入口','次数','等状态请求','请求到读完','读完至下一帧','端到端','≤1秒次数'],updates);
text.push('写入回执在临时服务器 ingestPx 完成后记录。分散在不同轮询相位送入唯一新价，观察匹配 DOM 后的 requestAnimationFrame，端到端包含自动化观测开销，视为上界。重点股在原选择版本上变动，观察时模拟源龄 '+q(focus.map(r=>r.age))+'。指数与重点股分别测量。','');
table('从受信输入事件到界面反馈',['入口','40卡','66次换池','6次搜索','6次详情','详情至首图完成（自点击）','日周月（次数）','分钟无数据（次数）'],clicks);
text.push('目录和池以抵达原目标、选中状态及文案为准。六行输入下池列表无股票行，这组不测满池渲染。搜索、详情以输入、代码切换计时，图表等待周期选中且不再显示读取中。有效柱数及文案见 journey 文件，分钟无数据的用时只代表失败反馈。','');
table('隔离服务顺序读取',['原入口','次数','服务端','本机 HTTP 加解析','HTTP 状态'],read('http').summary.map(r=>[r.url,r.total.n,r.service.median+' / '+r.service.p95,r.total.median+' / '+r.total.p95,r.status.join(',')]));
text.push('含首读。服务端从 request 事件到 finish 回调，本地 HTTP 从新连接发起至 JSON 解析完成。事件回调可能晚于客户端读取，不能相减得到网络延迟。状态码不代表数据有效，最后另清空行情的结果见 http.json 的 noQuotes。','');
table('刷新与缓存',['引擎','逐字节匹配文件','切换 SW','重载到可操作','20次缓存读取','缓存条目','离线读状态'],cache);
text.push('缓存读为 CacheStorage.match(/m) 加读完正文。旧版 #1151 同源升级后只剩新版，未缓存 API。','');
table('单独延迟诊断请求的对照',['引擎','注入延迟或故障','每组次数','原版首屏','差异后首屏','原版状态后等候','差异后等候','差异后诊断结果'],patches);
text.push('仅改变 /api/diag，原版与临时差异交替运行。16 秒注入会触发应用 15 秒超时。样本少且主机负载变化明显，不能外推加速比例。部分 WebKit 对照没有提速。每个页面只发起一次该请求。','');
console.log(text.join("\n").trimEnd());
