import {payloadRejection} from './muse-wiring-state.mjs';
// Labels and descriptions only from #1146 fd1d898 and review 8ac82ec.
// No demo observations or account state are imported.
import {aggregateKline} from './muse-wiring-stock.mjs';
const CARD_CATALOG=[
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
const RADAR24=[["R01", "原行情中心复用", "secCoreChain"], ["R02", "原机会雷达复用", "secCoreChain"], ["R03", "真实扫描队列", "secCoreChain"], ["R04", "公开扫描批次统计", "secCoreChain"], ["R05", "过期状态识别", "secCoreChain"], ["R06", "跨交易日数据隔离", "secCoreChain"], ["R07", "进度真实性门禁", "secCoreChain"], ["R08", "策略命中去重", "secCoreChain"], ["R09", "策略版本区分", "secCoreChain"], ["R10", "私密证据隔离", "secCoreChain"], ["R11", "原雷达后台集成", "secCoreChain"], ["R12", "全市场扫描覆盖率", "secCoreChain"], ["R13", "六大策略完整识别", "secCoreChain"], ["R14", "实时运行日志", "secCoreChain"], ["R15", "动态策略扫描界面", "secCoreChain"], ["R16", "多策略共振增强", "secCoreChain"], ["R17", "策略因子评分可视化", "secCoreChain"], ["R18", "每日信号战绩统计", "secCoreChain"], ["R19", "次日自动复盘", "secCoreChain"], ["R20", "策略历史表现排行", "secCoreChain"], ["R21", "飞书智能联动", "secCoreChain"], ["R22", "手机与电脑双端", "secCoreChain"], ["R23", "全系统回归", "secCoreChain"], ["R24", "生产真实行情验收", "secCoreChain"]];
const REVIEW13=[["REVIEW01", "每日市场复盘", "secMarket"], ["REVIEW02", "涨停池", "secMarket"], ["REVIEW03", "炸板池", "secMarket"], ["REVIEW04", "跌停分析", "secMarket"], ["REVIEW05", "连板梯队", "secMarket"], ["REVIEW06", "题材主线", "secMarket"], ["REVIEW07", "龙头榜", "secMarket"], ["REVIEW08", "集合竞价复盘", "secMarket"], ["REVIEW09", "每日选股复盘", "secMarket"], ["REVIEW10", "持续性复盘", "secMarket"], ["REVIEW11", "策略复盘", "secMarket"], ["REVIEW12", "明日观察计划", "secMarket"], ["REVIEW13", "历史复盘", "secMarket"]];
const PAGES11=[["command", "⌂", "全局指挥中心", "智能决策"], ["market", "◈", "市场分析中心", "市场分析"], ["strategy", "◆", "六大策略中心", "量化研究"], ["pick", "◎", "智能选股中心", "智能选股"], ["stock", "◍", "个股深度分析中心", "智能决策"], ["radar", "◉", "Radar 实时雷达中心", "智能选股"], ["position", "⬢", "持仓与风险管理中心", "风险管理"], ["review", "↺", "复盘与绩效中心", "成绩与复盘"], ["notify", "✉", "消息与飞书通知中心", "系统运行"], ["twin", "⬡", "数字孪生与系统健康中心", "数字孪生"], ["settings", "⚙", "系统设置与管理中心", "系统运行"]];
const appRoutes={
 command:'pulse/overview',market:'pulse/market-overview',strategy:'lab/strategies',
 pick:'opportunities/ranked',stock:'pulse/stock',radar:'opportunities/intraday',
 position:'assets/holdings',review:'pulse/review',notify:'inbox/all',
 twin:'settings/diagnostics',settings:'settings/preferences'
};
const NAV11=PAGES11.map(([id,,label])=>[label,id]);
const SECONDARY_DIRS=[
 ['40卡目录','secDirectory'],['22池目录','secPools'],['复盘13目录','secReview'],['Radar24对应','secRadar'],
 ['飞书五类','C07'],['模拟盘','C10'],['账户安全','C14'],['量化研究','C40'],['高级管理','C12'],
 ['验收详情','secClosure'],['逐卡校验','secClosure'],['逐项校验','sec423'],['核心链','secCoreChain']
];
const byCenter={
 command:[1],market:[2,17,18,19],strategy:[20,21,22,29,30],pick:[3],stock:[5,6],
 radar:[38],position:[8,9,10,27,28],review:[37,4,23,24,40],notify:[7,11,25,39],
 twin:[12,33,26,31,32],settings:[36,13,14,15,16,34,35]
};
const targets={market:['市场','secMarket'],pick:['股票池','secPools'],stock:['个股','secStock'],
 radar:['Radar24','secRadar'],review:['复盘13','secReview'],strategy:['核心链','secCoreChain']};
const CENTER_WIRING=Object.fromEntries(PAGES11.map(([id,,name])=>[id,{
 cards:byCenter[id].map(n=>'C'+String(n).padStart(2,'0')),
 sections:[targets[id]??['40卡目录','secDirectory'],['逐项校验','sec423']],
 gap:'独立 '+(id==='radar'?'Radar':name)+' 页在本核验视图未接通，业务操作请使用登录后的研究空间。'
}]));
const aggregatePeriod=(rows,period,code)=>aggregateKline(rows,period,{code,yearly:true});
export function mountCenterShell({$,esc,apiGet,selectStock,drawKline}){
 let canEdit=false,turn=0,timer,bars=[],stock=null,zoom=100,period='day';
 const toast=text=>{$('toast').textContent=text;};
 const hide=id=>$(id).classList.remove('show');
 function closeSearch(){
  turn++;clearTimeout(timer);hide('searchOverlay');
  $('searchInput').value='';$('searchResults').innerHTML='';
 }
 function closeSheet(){hide('mask');$('sheet').innerHTML='';}
 function closeFull(){cancelPress();redrawFull=null;rotated=false;$('kFull').classList.remove('rot');if(document.fullscreenElement===$('kFull'))document.exitFullscreen?.().catch(()=>{});hide('kFull');$('kFull').innerHTML='';}
 function showSheet(title,html,id='sheetClose'){
  closeSearch();$('mask').classList.add('show');
  $('sheet').innerHTML='<button id="'+id+'">关闭</button><h2>'+esc(title)+'</h2>'+html;
  $(id).onclick=closeSheet;$(id).focus?.();
 }
 function go(id){
  closeSearch();closeSheet();
  if(CENTER_WIRING[id])return openCenter(id);
  if(/^C\d{2}$/.test(id))return inspectCard(id);
  $(id)?.scrollIntoView?.();toast('已直达本页接线区');
 }
 function goto423(id){
  go('sec423');$('in423Id').value=id;$('in423Payload').value='';$('out423').innerHTML='';
  toast(id+' 已带入逐项校验');
 }
 const button=(attr,value,text)=>'<button data-'+attr+'="'+esc(value)+'" data-label="'+esc(text)+'">'+esc(text)+'</button>';
 function hook(el,key,fn){
  for(const b of el.querySelectorAll('button[data-'+key+']'))b.onclick=()=>fn(b.dataset[key]);
 }
 const links=rows=>rows.map(([name,id])=>button('go',id,name)).join('');
 const cardButtons=rows=>rows.map(([id,title])=>button('card',id,id+' · '+title)).join('');
 function inspectCard(id){
  const [,title,description,path]=CARD_CATALOG.find(row=>row[0]===id);
  showSheet(id+' · '+title,'<p>'+esc(description)+'</p><p>'+esc(path)+'</p><button id="sheetCardGo">查看已接入部分</button>');
  $('sheetCardGo').onclick=()=>{
   go('secClosure');$('inCardId').value=id;$('inCardPayload').value='';$('outCard').innerHTML='';
   $('btnCard').scrollIntoView?.();toast(id+' 已带入逐卡校验');
  };
 }
 function renderCardDir(q=''){
  $('outCardDir').innerHTML=cardButtons(CARD_CATALOG.filter(row=>row.join(' ').toLowerCase().includes(q.toLowerCase())));
  hook($('outCardDir'),'card',inspectCard);
 }
 function openCenter(id){
  const w=CENTER_WIRING[id];if(!w)return;
  const direct=canEdit||!['position','twin','settings'].includes(id)
    ? '<a href="/nova/index.html#/'+appRoutes[id]+'">进入业务工作区</a>' : '';
  showSheet(PAGES11.find(row=>row[0]===id)[2],direct+links(w.sections)+'<p>'+esc(w.gap)+'</p>'+
   cardButtons(CARD_CATALOG.filter(([key])=>w.cards.includes(key))));
  hook($('sheet'),'go',go);hook($('sheet'),'card',inspectCard);
 }
 function openMore(){
  showSheet('全部中心',links([...NAV11,...SECONDARY_DIRS]),'moreClose');
  hook($('sheet'),'go',go);
 }
 function openSearch(){
  closeSheet();$('searchOverlay').classList.add('show');$('searchInput').focus?.();
 }
 function search(){
  const q=$('searchInput').value.trim().toLowerCase(),t=++turn,el=$('searchResults');
  clearTimeout(timer);
  const matches=row=>row.join(' ').toLowerCase().includes(q);
  const hits=(list,key)=>list.filter(matches).map(([id,title])=>button(key,id,id+' · '+title)).join('');
  const local=links([...NAV11,...SECONDARY_DIRS].filter(matches))+cardButtons(CARD_CATALOG.filter(matches))+
   hits(REVIEW13,'reviewhit')+hits(RADAR24,'radarhit');
  function render(extra){
   el.innerHTML=local+extra;hook(el,'go',go);hook(el,'card',inspectCard);
   for(const [key,section,title] of [['reviewhit','secReview','复盘13'],['radarhit','secRadar','Radar24']])
    hook(el,key,id=>{go(section);$(id)?.scrollIntoView?.();toast(id+' '+title);});
   hook(el,'stock',code=>{go('secStock');$('inCode').value=code;return selectStock(code,'search');});
  }
  render('');
  if(q)timer=setTimeout(async()=>{
   try{
    const data=await apiGet('/api/search?q='+encodeURIComponent(q));
    if(t!==turn)return;
    if(payloadRejection(data) || !Array.isArray(data?.items))throw Error('股票查询结果不可用');
    const rows=data.items.filter(x=>/^\d{6}$/.test(x?.code)).slice(0,15);
    render(rows.map(x=>button('stock',x.code,x.code+' '+(x.name??''))).join('')||'<p>无股票匹配</p>');
   }catch{if(t===turn)render('<p>股票查询失败</p>');}
  },240);
 }
 let rotated=false,pressTimer,redrawFull=null;
 function cancelPress(){clearTimeout(pressTimer);pressTimer=null;}
 function full(){
  cancelPress();
  const el=$('kFull'),agg=aggregatePeriod(bars,period,stock);
  const visible=agg.rows.slice(-zoom);
  el.classList.add('show');
  el.innerHTML='<div class="k-controls"><button id="kFullClose">关闭</button><b>K线全屏 · '+esc(stock??'未选股')+'</b>'+
   [['day','日线'],['week','周线'],['month','月线'],['year','年线']].map(([id,name])=>button('kperiod',id,name)).join('')+
   button('kzoom','in','放大')+button('kzoom','out','缩小')+
   '<button id="orient">横屏</button></div><div>聚合 '+agg.rows.length+' 根 · 跳过 '+agg.skipped+' 根</div>'+
   '<canvas id="fullChart"></canvas><output id="fullBar"></output>';
  $('kFullClose').onclick=closeFull;
  const canvas=$('fullChart'),readout=$('fullBar'),orient=$('orient');
  function draw(){
   cancelPress();
   const landscape=window.innerWidth>=window.innerHeight;
   if(landscape)rotated=false;
   el.classList.toggle('rot',rotated);
   orient.disabled=landscape;
   orient.textContent=landscape?'已横屏':rotated?'竖屏':'横屏';
   readout.textContent=visible.length?'移动鼠标或长按查看当根行情':'无可核对的K线';
   drawKline(visible,canvas);
  }
  function inspect(x,y){
   const rect=canvas.getBoundingClientRect();
   const position=rotated?(y-rect.top)/rect.height:(x-rect.left)/rect.width;
   if(!(position>=0&&position<=1)||!visible.length)return;
   const row=visible[Math.min(visible.length-1,Math.floor(position*visible.length))];
   readout.textContent=row.date+' · 开 '+row.open+' 高 '+row.high+' 低 '+row.low+' 收 '+row.close;
  }
  canvas.onpointerdown=e=>{
   cancelPress();
   if(e.pointerType==='mouse')inspect(e.clientX,e.clientY);
   else if(e.isPrimary)pressTimer=setTimeout(()=>inspect(e.clientX,e.clientY),320);
  };
  canvas.onpointermove=e=>{if(e.pointerType==='mouse')inspect(e.clientX,e.clientY);};
  canvas.onpointerup=canvas.onpointercancel=canvas.onpointerleave=cancelPress;
  orient.onclick=async()=>{
   if(rotated){rotated=false;draw();return;}
   try{
    if(document.fullscreenElement!==el)await el.requestFullscreen();
    if(redrawFull!==draw||document.fullscreenElement!==el)return;
    await screen.orientation.lock('landscape');
   }catch{
    // Browsers without a native orientation lock still support in-panel rotation.
    if(redrawFull!==draw)return;
    rotated=true;
   }
   if(redrawFull===draw)draw();
  };
  hook(el,'kperiod',next=>{period=next;full();});
  hook(el,'kzoom',mode=>{zoom=Math.min(400,Math.max(10,zoom+(mode==='in'?-10:10)));full();});
  redrawFull=draw;
  draw();
 }
 window.addEventListener?.('resize',()=>redrawFull?.());
 function renderList(list,id,key){
  $(id).innerHTML=list.map(([code,name,target])=>'<p id="'+code+'">'+code+' · '+esc(name)+' · 未判定 '+
   button(key+'go',target,'查看来源')+(code==='R24'?'外部验收':button(key+'check',code,'带入校验'))+'</p>').join('');
  if(key==='review'){hook($(id),'reviewgo',go);hook($(id),'reviewcheck',goto423);return;}
  for(const [suffix,fn] of [['go',go],['check',goto423]]){
   for(const b of $(id).querySelectorAll('button[data-'+key+suffix+']'))
    b.onclick=()=>fn(b.getAttribute('data-'+key+suffix));
  }
 }
 function market(state){
  canEdit=state?.sessionRole==='edit';
  const items=state?.opportunityRadar?.items;
  $('metaRadar').textContent='opportunityRadar '+(Array.isArray(items)?'已取 '+items.length+' 条':'未取得')+'，不逐项冒充证据通过';
  $('metaReview').textContent='复盘目录不逐项冒充证据通过，五期限绩效面未接通有效凭据前不计收益';
 }
 function chart(code,rows){
  closeFull();stock=code;bars=rows;zoom=100;
 }
 function reset(){closeSearch();closeSheet();chart(null,[]);market(null);toast('');}
 $('sideNav').innerHTML=['市场分析','智能选股','智能决策','成绩与复盘','数字孪生','量化研究','风险管理','系统运行'].map(group=>
  '<details open><summary>'+group+'</summary>'+links(PAGES11.filter(row=>row[3]===group).map(([id,,name])=>[name,id]))+'</details>').join('')+links(SECONDARY_DIRS);
 hook($('sideNav'),'go',go);
 $('bottomNav').hidden=false;
 for(const b of $('bottomNav').querySelectorAll('button[data-page]'))b.onclick=()=>b.dataset.page==='more'?openMore():go(b.dataset.page);
 $('navToggle').onclick=()=>window.innerWidth<=820?openMore():$('sideNav').classList.toggle('collapsed');
 $('btnTheme').onclick=()=>document.body.classList.toggle('light');
 $('btnGlobalSearch').onclick=openSearch;$('searchClose').onclick=closeSearch;
 $('searchInput').addEventListener('input',search);
 $('cardFilter').addEventListener('input',()=>renderCardDir($('cardFilter').value.trim()));
 $('btnKFull').onclick=()=>{period=$('selPeriod').value||'day';full();};
 $('maLegend').innerHTML='MA5 · MA10 · MA20 · MA60';
 document.addEventListener?.('keydown',e=>{if(e.key==='Escape'){closeSearch();closeSheet();closeFull();}});
 renderCardDir();renderList(RADAR24,'outRadar24','radar-');renderList(REVIEW13,'outReview13','review');market(null);
 return {market,chart,reset,CARD_CATALOG,NAV11,PAGES11,SECONDARY_DIRS,CENTER_WIRING,RADAR24,REVIEW13,
  openMore,openSearch,renderCardDir,openCenter,goto423,aggregatePeriod};
}
