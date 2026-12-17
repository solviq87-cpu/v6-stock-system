// Isolated read-only entry. Frozen layout and chart renderer from #1146 fd1d898.
// Never import the prototype's generated quotes, positions, timers or signals.
import {createClient} from './client.js';
import {POOLS,poolStateResult} from './market.js';
const {api}=createClient({onUnauthorized:()=>{location.replace('/nova/index.html')}});
const main=$('#main'), num=(n,u='')=>Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:4})+u:'未知';
const stamp=t=>Number.isSafeInteger(t)&&t>0&&t<=8e15?new Date(t+28800000).toISOString().slice(0,19).replace('T',' '):'时点未知';
const text=x=>esc(x??'未知'),valid=c=>typeof c==='string'&&/^\d{6}$/.test(c);
const catalog=[
["C01", "刷新与时点状态胶囊", "交易日、行情时点、收件时间分列，切后台再返回不能刷新旧时点", "全局指挥/刷新栏详情"],
["C02", "市场脉冲", "同一批次核对两端指数、涨跌家数、样本范围和更新时间，缺数保留未判定", "市场分析"],
["C03", "机会池（七池）", "七池分别核日期、状态、分母、分页与去重。锁页、未发布、快照和零命中可区分", "智能选股/22池目录"],
["C04", "竞价复盘", "同代码与竞价日核对冻结信号、日线字段和下个交易日，缺档显示原因", "复盘13/竞价复盘"],
["C05", "全局搜索", "保留六位代码前导零，快速连搜只显示最后一次的结果", "顶栏搜索"],
["C06", "个股详情", "日线与标注按所选日期对齐。无成交量或资金流保持未知，只读不展示私有成交", "个股深度"],
["C07", "自动推送偏好与实发", "按通道和规则展示实际范围，配置版本冲突须重读，未经确认不得外发", "消息飞书/偏好"],
["C08", "持仓资产簿", "持仓申报与其他账户分开。资本、仓位与缺价状态一致，修改受权限与回读保护", "持仓风险"],
["C09", "风控巡检", "静音按 muted 布尔值回读，风险证据缺失时不报安全，巡检与通知分别核对", "持仓风险/巡检"],
["C10", "模拟盘", "按独立模拟账户及原始交易日核委托、成交和拒绝。杜绝切换后显示上一账户结果", "持仓风险/模拟盘"],
["C11", "推送记录与回执", "以 log 和单条真实回执为准。受理、拒绝、超时、未知与终端确认分列", "消息飞书/记录详情"],
["C12", "检测中心", "采集退避、行情覆盖、归档状态及上次成功时点与原始应答一致", "数字孪生/高级管理检测"],
["C13", "身份与访问", "退出或失效时立即清除受保护状态，旧请求返回不得恢复旧身份数据", "设置/账户安全"],
["C14", "口令安全（修改密码）", "校验原操作步骤和权限，未完成验证前不得提示修改成功。使用隔离身份", "设置/账户安全表单"],
["C15", "设备授权与管理", "批准、拒绝及撤销按真实动作二次确认，核对目标唯一性、返回计数并回读", "设置/设备审批"],
["C16", "找回手机", "校验绑定状态与脱敏展示。隔离验证取消、过期和错码，禁止实发", "设置/手机改绑(原系统表单缺失已补设计)"],
["C17", "板块主线与指数", "板块日期只传一次，与成分生效范围、个股、指数交易日匹配", "市场分析"],
["C18", "ETF 及大资金", "资金金额和比例带单位、来源、时钟，不能把估计值当作成交记录", "量化研究"],
["C19", "政策事件与新闻公告", "区分发布时间与可知时间，撤回、失效、缺源时不得生成确定判断", "量化研究"],
["C20", "策略竞争", "按策略版本和样本量展示竞争结果，未校准分值不称为胜率", "量化研究/六大策略"],
["C21", "AI 研究与因子", "当前模型、样本外验证、缺失因子与未启用功能分别列示", "量化研究"],
["C22", "历史回测", "核对任务身份和结果归属，查询取消不能显示已停止后台作业", "量化研究/回测"],
["C23", "复盘进化与学习", "按原交易日和 days 键核对五期限，未到期、无法估值与已观察零变化分列", "复盘/量化研究"],
["C24", "研究档案", "指定工作台 mode 后再读，标明原件、来源与不可用原因", "量化研究"],
["C25", "通知路由与通道", "公共与私密通道独立。编辑需版本和验证，失败与超时不得自动重发或换通道", "消息飞书/路由"],
["C26", "数据采集与研究证据", "股票代码与 provider 同时提供。区分已有档案读取和主动采集、导入，核实影响", "量化研究/高级管理"],
["C27", "权威账本", "以各自权威账本为准，模拟、申报和正式账户不可拼接或互写", "模拟盘/账本"],
["C28", "风险证据导入", "导入校验、拒绝和重复提交给出实际结果，未接入能力不生成成功提示", "量化研究/导入"],
["C29", "36 规则", "各规则观察记录与正式选股分列，未运行、无证据和零命中分列", "量化研究"],
["C30", "自适应与完整实验", "验证任务、进度、失败和完成时点，关闭页面不等于终止后台任务", "量化研究/实验"],
["C31", "缓存磁盘实验", "区分扫描、缓存及持久化，写入须确认并回读，失败保留原状态", "高级管理"],
["C32", "模型运行与容量检测", "资源不足时展示拒绝原因和上次成功，实验可用性与生产就绪分列", "高级管理"],
["C33", "系统就绪与版本", "页面版本、服务运行版本、部署提交独立显示。未知版本不能标为已更新", "数字孪生/高级管理"],
["C34", "受控源码", "核对授权显示与受限状态，不抓取受控源码作为页面示例，不在附件保留内容", "高级管理(权限提示)"],
["C35", "发布收件箱", "本阶段只对照权限与流程，不入发布队列或触发命令。正式部署仅限 WorkBuddy", "高级管理"],
["C36", "外观与本机偏好", "只核本机偏好与不同屏幕适配，保留定版设计，不声称云端同步", "设置"],
["C37", "决策中心与每日选股复盘", "按决策、批次和版本追踪入选、拒绝、待回验及实际到账结果，保留分母", "指挥/复盘"],
["C38", "机会雷达与异动盯盘", "雷达接收与异动订阅区分。目标身份、启用状态和支持的触发条件必须可回读", "Radar"],
["C39", "投资助手", "只读预览与配置保存分开。历史不可用或分页变化时不显示空历史与送达", "量化研究/助手"],
["C40", "证据工作台与深度研究", "提供代码、日期和实际模式，区分长任务超时和查无证据，确认回包归属后展示", "量化研究/工作台"]
];
let state={},request=0,query=0,chartTurn=0,series=null,current='',selectedPool='limits',origin=null;
const periods={day:'日',month:'月',year:'年'};
Object.assign(window,{navStack:[],kZoom:0,kPeriod:'day',kMAoff:{},go,goBack,openSearch,closeSearch,renderSearch,
 clearSearch(){ $('#searchInput').value='';renderSearch('') },
 openSheet(s){$('#sheet').innerHTML=s;$('#mask').classList.add('show')},
 closeSheet(){$('#mask').classList.remove('show')},
 genSeries:()=>series,stockQuote:()=>({date:series.dates.at(-1),perName:periods[kPeriod],arrow:''}),
 redrawKlines:draw,openStock,selectPool,loadChart});
$('#navToggle').onclick=()=>matchMedia('(max-width:820px)').matches?bottomGo('more'):document.body.classList.toggle('nav-collapsed');
$('#mask').onclick=e=>{if(e.target===$('#mask'))closeSheet()};
function closeSearch(){query++;$('#searchOverlay').classList.remove('show')}
function openSearch(){$('#searchOverlay').classList.add('show');$('#searchInput').focus();renderSearch($('#searchInput').value)}
function link(r,context){return valid(r.code)?'<button class="btn text stock-link" data-code="'+r.code+'" data-review="'+(context==='review'?'yes':'no')+'" onclick="openStock(this.dataset.code,this.dataset.review)">'+text(r.name)+' · '+r.code+'</button>':''}
async function renderSearch(value){
 const id=++query,box=$('#searchResults'),q=value.trim();
 box.textContent=q?'查询中…':'输入名称或六位代码，查看行情与证据';
 if(!q){box.innerHTML=directory();return;}
 const cards=directory(q);box.innerHTML=cards;
 if(/^c[0-9]{0,2}$/i.test(q))return;
 await new Promise(r=>setTimeout(r,240));if(id!==query)return;
 try{
  const data=await api('/api/search?q='+encodeURIComponent(q));
  if(id!==query)return;
  box.innerHTML=cards+data.items.map(r=>'<div class="kv">'+link(r)+'<span>'+num(r.price,' 元')+' · '+stamp(r.currentQuote?.quoteAt)+'</span></div>').join('')||'当前行情名册未匹配，请核对代码或名称';
 }catch{if(id===query)box.textContent='搜索失败，请检查网络后重试'}
}
function directory(filter=''){
 const rows=catalog.filter(row=>row.join(' ').toLowerCase().includes(filter.toLowerCase()));
 return rows.map(([id,name])=>'<button class="navitem" data-card="'+id+'" onclick="inspectCard(this.dataset.card)">'+id+' · '+text(name)+'</button>').join('');
}
function inspectCard(id){
 const [,name,check,path]=catalog.find(row=>row[0]===id);
 const destinations={C01:'command',C02:'market',C03:'pick',C05:'stock',C06:'stock',C12:'twin',C26:'twin',C33:'twin',C37:'review',C38:'radar'};
 const dest=destinations[id];
 const note=id==='C16'?'换绑需要专用验证码，当前只读环境不发码、不换绑。待隔离验证取消、错码和过期。':
 dest?'仅开放部分只读信息，仍需逐项验证下列原要求。':'尚未接入可核验的业务数据与操作回执。待原权限和同场景数据核对后复验。';
 closeSearch();
 openSheet('<button class="btn ghost sm" onclick="closeSheet()">关闭</button><h2>'+id+' '+text(name)+'</h2><p>'+text(path)+'</p><p class="hint">'+note+'</p><p>'+text(check)+'</p>'+
 (dest?'<button class="btn" data-to="'+dest+'" onclick="closeSheet();if(this.dataset.to===&quot;stock&quot;){clearSearch();openSearch()}else go(this.dataset.to)">查看已接入部分</button>':'')+
 '<button class="btn ghost" onclick="showDirectory()">全部卡片</button>');
}
function showDirectory(){openSheet('<button class="btn ghost sm" onclick="closeSheet()">关闭</button><h2>40 卡目录</h2>'+directory())}
Object.assign(window,{inspectCard,showDirectory});
function go(id,back=false){
 if(!back&&cur!==id)navStack.push({id:cur,top:main.scrollTop||scrollY,pool:selectedPool,code:current,origin});
 cur=id;request++;chartTurn++;series=null;closeSearch();closeSheet();renderNav();
 main.scrollTop=0;scrollTo(0,0);
 if(id==='stock'&&current)return detail(current);
 if(id==='stock')openSearch();
 render();
}
function goBack(){
 const prior=navStack.pop();if(!prior)return go('command',true);
 selectedPool=prior.pool;current=prior.code;origin=prior.origin;go(prior.id,true);
 requestAnimationFrame(()=>{main.scrollTop=prior.top;scrollTo(0,prior.top)})
}
function review(){
 const day=state.ztReviewPoolMeta?.tradeDate;
 return (state.ztReviewPool||[]).filter(r=>valid(r.code)&&day&&r.tradeDate===day&&r.canNotify===false&&r.canTrade===false);
}
function selectPool(id){selectedPool=id;go('pick')}
function poolCard(){
 const def=POOLS.find(p=>p[0]===selectedPool);
 const archived=selectedPool==='limits',meta=state.ztReviewPoolMeta;
 const accessible=def?.[3]?.startsWith('state:')&&(def[4]!=='edit'||state.sessionRole==='edit')&&
  (selectedPool==='focused'?Array.isArray(state.dashboard?.rows):state[def[3].slice(6)]!=null);
 const data=archived?{items:review(),snapshotDay:meta?.tradeDate}:accessible?poolStateResult(def,state):null;
 const items=data?.snapshotDay?data.items.filter(r=>valid(r.code)&&(!r.tradeDate||r.tradeDate===data.snapshotDay)):[];
 const tabs=POOLS.map(([id,name])=>'<button class="btn sm '+(id===selectedPool?'':'ghost')+'" data-pool="'+id+'" onclick="selectPool(this.dataset.pool)">'+text(name)+'</button>').join(' ');
 const rows=items.map(r=>'<div class="kv">'+link(r,archived?'review':null)+'<span>'+text(r.sector)+' · '+num(r.price,' 元')+' · '+num(r.pct,'%')+'</span></div>').join('');
 return card('股票池 · '+text(def?.[1]),'各池分别核对来源与时点，历史收录不构成实时推荐。','<details><summary>切换股票池</summary><div class="acts">'+tabs+'</div></details><p class="hint">'+text(data?.snapshotDay)+' · '+(archived?'涨停复盘 · '+text(meta?.source)+' · ':'')+(items.length?'可查看 '+items.length+' 只':'未取得可核验结果')+'</p>'+(rows||'缺少该池的有效数据或查看权限。待同日扫描回执和权限核验后重读，不能判作零命中。'),'span12');
}
function overview(){
 const l=state.exchangeListing,q=l?.quotes;
 if(!q)return card('市场范围待核','当日名册或同日快照未就绪，不能计算全市场覆盖率。','仍可搜索带日期的个股或查看历史复盘。','span12');
 const vals=[['名册',l.listed],['同日报价',q.dated],['涨',q.rising,'up'],['跌',q.falling,'down'],['平',q.flat],['未判',q.changeUnknown],['冲突',q.conflict],['读取时 15 秒内',q.within15s]];
 return '<section class="market-strip span12"><div class="ms-head"><b>'+text(l.day)+'　交易所名册</b>采集结束 '+stamp(q.batchAt)+'　核对 '+stamp(q.evaluatedAt)+'</div><div class="ms-grid">'+vals.map(([name,n,c])=>'<div class="ms-cell"><div class="ms-name">'+name+'</div><div class="ms-val '+(c||'')+'">'+num(n)+'</div></div>').join('')+'</div><p class="hint">同日报价含过期记录。冲突数仅反映该名册比对。时点在窗口内也不代表授权或独立价格验证通过。</p></section>';
}
function render(){
 const page=PAGES.find(p=>p.id===cur)||PAGES[0];
 let body='';
 if(['command','market','pick','review'].includes(cur)){
  body=overview()+card('市场与选股','上海、深圳、北京 · 仅供查阅','<div class="acts"><button class="btn" id="limits" onclick="selectPool(\'limits\')">涨停复盘</button><button class="btn ghost" onclick="openSearch()">搜索股票</button><button class="btn ghost" onclick="location.reload()">刷新</button><button class="btn ghost" onclick="showDirectory()">40 卡目录</button></div>','span12');
  if(cur==='pick'||cur==='review')body+=poolCard();
  else body+=card('最近一次涨停复盘',text(state.ztReviewPoolMeta?.tradeDate)+' · 历史来源记录，点击查看封板依据',review().slice(0,6).map(r=>'<div class="kv">'+link(r,'review')+'<b>'+num(r.price,' 元')+'</b></div>').join('')||'暂无原始记录，需重新核对来源。','span12');
 }else if(cur==='twin'){
  const l=state.exchangeListing,m=state.marketRecovery;
  body=card('采集与恢复','仅展示当前只读会话的服务端记录',kv([['会话',text(state.sessionRole)],['快照结构版本',num(state.snapshotSchemaVersion)],['名册接收',stamp(l?.receivedAt)],['数据日',text(l?.day)],['恢复阶段',text(m?.phase)],['最近成功',stamp(m?.lastSuccessAt)]])+'<p style="overflow-wrap:anywhere">名册 SHA-256 · '+text(l?.sha256)+'</p><p>市场缺项 · '+text(m?.missingFields?.join('、'))+'</p>','span12');
 }else if(cur==='radar'){
  const r=state.opportunityRadar;
  body=card('机会雷达','来源日期 '+text(r?.day)+' · '+stamp(r?.asOf),kv([['任务状态',text(r?.scanProgress?.work?.status)],['待处理',num(r?.scanProgress?.work?.pending)],['扫描进度',num(r?.scanProgress?.progressPercent,'%')],['全市场核验',r?.scanProgress?.fullMarketCertified===true?'已核验':'未确认']])+((r?.items||[]).map(link).join('')||'没有可展示的信号证据，待盘中扫描，不能判定全市场无命中。'),'span12');
 }else{
  body=card(page.name,'联调中 · 尚未完成真实业务验收','本页暂缺对应的真实数据、权限或操作回执。未接通内容不提供判断或写入。<button class="btn ghost" onclick="showDirectory()">40 卡目录</button><div class="acts"><a class="btn ghost" href="/nova/tianshu.html?live=1">打开原版</a></div>','span12');
 }
 main.innerHTML=head(page,'绯曜 FAYO · 北京时间 · 只读，不执行交易和发送')+'<div class="grid">'+body+'</div>';
}
function openStock(code,context){
 if(!valid(code))return;
 const selected=context==='yes'?review().find(r=>r.code===code):null;
 if(cur!=='stock')navStack.push({id:cur,top:main.scrollTop||scrollY,pool:selectedPool});
 origin=selected||null;current=code;go('stock',true);
}
async function detail(code){
 const turn=++request;
 main.innerHTML='<p role="status">正在核对 '+code+' 行情与日线…</p>';
 try{
 const d=await api('/api/analyze?code='+code);if(turn!==request)return;
 if(d.code!==code||d.currentQuote&&d.currentQuote.code!==code)throw Error('证券不匹配');
 const q=d.currentQuote||{},v=q.volumeStats||{},r=origin?.code===code?origin:null;
 const metrics=[['前收',num(q.preClose)],['开盘',num(q.open)],['最高',num(q.high)],['最低',num(q.low)],['成交量',num(q.volumeShares,' 股')],['成交额',num(q.amountYuan,' 元')],['换手率',num(q.turnover,'%')],['量比',num(q.volumeRatio)],['流通市值',num(Number.isFinite(q.floatCap)?q.floatCap/1e8:null,' 亿')],['支撑',num(q.levels?.supports?.[0]?.price)],['压力',num(q.levels?.resistances?.[0]?.price)]];
 const levels=q.levels;
 const levelsHtml=['supports','resistances'].map((key,i)=>(levels?.[key]||[]).map(level=>
  '<p>'+(i?'压力':'支撑')+' '+num(level.price,' 元')+' · '+text(level.status)+' · 距现价 '+num(level.distancePct,'%')+'</p>'+
  (level.reasons||[]).map(reason=>'<p class="hint">'+text(({ 'swing-low':'波段低点','swing-high':'波段高点'})[reason.kind]||reason.kind)+' · '+text(reason.date)+' · 确认日 '+text(reason.confirmed)+' · 相对前五日均量 '+num(reason.volumeVsPrior5,' 倍')+'</p>').join('')).join('')).join('');
 const basis=card('量价计算依据','量价历史截至 '+text(v.historyThrough)+' · '+text(v.historySource)+' · 接收 '+stamp(v.historyReceivedAt),
 kv([['前五日均量',num(v.avgVolume5,' 股')],['前十日均量',num(v.avgVolume10,' 股')],['前二十日均量',num(v.avgVolume20,' 股')],['累计交易分钟',num(v.tradingMinutes)],['全日成交量 ÷ 前五日均量',num(v.dayVolumeMultiple)],['盘中量比',num(v.liveVolumeRatio)],['量价变化',text(v.volumeChange)+' · '+text(v.priceChange)]])+
 '<p>支撑与压力 · 历史截至 '+text(levels?.throughDay)+'</p>'+(levelsHtml||text(q.levelReason||'缺少已确认的历史价位')),'span12');
 const evidence=r?kv([['来源',text(r.tradeDate)+' · '+text(r.src)],['记录接收',stamp(r.receivedAt)],['板块',text(r.sector)],['首次封板',text(r.firstSeal)],['开板次数',num(r.breakCount)],['封单金额',num(r.sealAmount,' 元')]])+'<p>'+text(r.why||r.reason||'缺少具体判断依据，不能推断策略命中')+'</p>':'当前入口没有携带涨停复盘证据。请从对应交易日的涨停复盘进入，其他策略命中需独立证据。';
 main.innerHTML=head(PAGES.find(p=>p.id==='stock'),'行情与历史入池依据分时点显示')+
 '<section class="stock-hero"><div class="sh-top"><div class="sh-id"><span class="sh-name">'+text(d.name)+'</span> <span class="sh-code">'+code+'</span><div class="sh-sub">'+text(q.quoteSource)+' · '+stamp(q.quoteAt)+' · '+text(q.priceBasis)+' · 仅作原时点观察</div></div><button class="btn ghost sm" onclick="openSearch()">切换股票</button></div>'+
 '<div class="sh-price-row"><span class="sh-price '+(q.pct>0?'up':q.pct<0?'down':'')+'">'+num(q.price)+'</span><span class="sh-chg">'+num(q.pct,'%')+'</span></div><div class="ind-strip">'+metrics.map(([k,n])=>'<div class="ind-cell"><div class="ic-name">'+k+'</div><div class="ic-val">'+n+'</div></div>').join('')+'</div><p class="hint">接收 '+stamp(q.receivedAt)+' · '+text(v.reason||(v.status==='close'?'盘后按全日成交量与前五日均量之比展示':'量比按对应交易时段计算，缺数不作零处理'))+'</p></section>'+
 '<div class="grid">'+card('K 线','日线来源 '+text(d.historySource)+' · 截至 '+text(d.historyThrough)+' · 均线仅按已取得周期计算','<div class="k-toolbar"><div class="seg sm">'+Object.entries(periods).map(([k,n])=>'<button data-period="'+k+'" onclick="loadChart(this.dataset.period)">'+n+'线</button>').join('')+'</div><button class="btn ghost sm" id="full">全屏</button></div><div id="kline"></div><div class="kline-read" id="kread"></div>','span8')+
 card('判断证据','涨停池收录与策略推荐分开，历史记录不用于当前交易。',evidence,'span4')+basis+'</div>';
 $('#full').onclick=()=>{const c=$('#kline').closest('.card');if(document.fullscreenElement)document.exitFullscreen();else if(c.requestFullscreen)c.requestFullscreen().catch(()=>toast('设备不支持全屏'));else toast('设备不支持全屏')};
 loadChart('day');
 }catch{if(turn===request)main.innerHTML='<button class="btn" onclick="goBack()">返回</button><p>个股资料缺失或响应异常，已停止展示。请重新查询。</p>'}
}
async function loadChart(period){
 if(!Object.hasOwn(periods,period))return;
 const t=++chartTurn,code=current;
 series=null;kPeriod=period;kZoom=0;
 document.querySelectorAll('[data-period]').forEach(b=>b.classList.toggle('on',b.dataset.period===period));
 $('#kline').textContent='读取中…';$('#kread').textContent='';
 try{
  const k=await api('/api/kline?code='+code+'&period='+period+'&n=120');
  if(t!==chartTurn)return;
  if(k.code!==code||k.period!==period||k.priceBasis!=='qfq'||!k.rows?.length)throw Error();
  const data=k.rows.map((r,i)=>{
   if(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||i&&r.date<=k.rows[i-1].date||
      ![r.open,r.high,r.low,r.close].every(x=>Number.isFinite(x)&&x>0)||r.low>Math.min(r.open,r.close)||r.high<Math.max(r.open,r.close)||
      r.volumeShares!==null&&(!Number.isSafeInteger(r.volumeShares)||r.volumeShares<0))throw Error();
   return {o:r.open,c:r.close,h:r.high,l:r.low,v:r.volumeShares===null?null:r.volumeShares/1e6,partial:r.periodComplete!==true};
  });
  series={data,dates:k.rows.map(r=>r.date),total:data.length,n:Math.min(data.length,{day:36,month:24,year:14}[period])};
  draw();
 }catch{if(t===chartTurn){series=null;$('#kline').textContent='缺少可核对的前复权量价记录，请稍后重读。'}}
}
function draw(){if(series&&$('#kline'))drawKline()}
window.addEventListener('resize',draw);
document.addEventListener('fullscreenchange',draw);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeSearch();closeSheet()}});
main.textContent='正在读取市场快照…';
try{state=await api('/api/state');go('command')}
catch{main.innerHTML='行情读取失败，未使用演示数据。<button class="btn" onclick="location.reload()">重试</button>'}
