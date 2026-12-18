
"use strict";
var $=function(s){return document.querySelector(s)};
function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;")}
function toast(m){var t=$("#toast");t.textContent=m;t.classList.add("show");clearTimeout(t._h);t._h=setTimeout(function(){t.classList.remove("show")},2600)}
function tag(t,cls){var ic={ok:"✓ ",warn:"⚠ ",bad:"✕ ",info:"ℹ ",sel:"✓ ",watch:"◐ ",excl:"✕ ",invalid:"⊘ "}[cls]||"";
 return '<span class="tag '+(cls||"")+'">'+ic+t+'</span>'}
function card(title,hint,body,span,tg){return '<section class="card '+(span||"span4")+'"><h3>'+title+(tg?tag(tg[0],tg[1]):"")+'</h3>'+(hint?'<p class="hint">'+hint+'</p>':"")+body+'</section>'}
function safeVal(v,fallback){
 if(v==null||v===""||(typeof v==="number"&&isNaN(v)))return fallback||"暂无";
 var s=String(v).trim();
 if(s==="NaN"||s==="null"||s==="undefined"||s==="--"||s==="[object Object]")return fallback||"暂无";
 return v;
}
function kv(rows){return rows.map(function(r){return '<div class="kv"><span>'+r[0]+'</span><b class="'+(r[2]||"")+'">'+safeVal(r[1])+'</b></div>'}).join("")}
function bar(p,cls){return '<div class="bar"><i class="'+(cls||"")+'" style="width:'+p+'%"></i></div>'}
var PAGES=[
 {id:"command",icon:"⌂",name:"全局指挥中心",center:"智能决策"},
 {id:"market",icon:"◈",name:"市场分析中心",center:"市场分析"},
 {id:"strategy",icon:"◆",name:"六大策略中心",center:"量化研究"},
 {id:"pick",icon:"◎",name:"智能选股中心",center:"智能选股"},
 {id:"stock",icon:"◍",name:"个股深度分析中心",center:"智能决策"},
 {id:"radar",icon:"◉",name:"Radar 实时雷达中心",center:"智能选股"},
 {id:"position",icon:"⬢",name:"持仓与风险管理中心",center:"风险管理"},
 {id:"review",icon:"↺",name:"复盘与绩效中心",center:"成绩与复盘"},
 {id:"notify",icon:"✉",name:"消息与飞书通知中心",center:"系统运行"},
 {id:"twin",icon:"⬡",name:"数字孪生与系统健康中心",center:"数字孪生"},
 {id:"settings",icon:"⚙",name:"系统设置与管理中心",center:"系统运行"}
];
var cur="command", curState="normal";
var CENTERS=["市场分析","智能选股","智能决策","成绩与复盘","数字孪生","量化研究","风险管理","系统运行"];
var closedGroups={};
function renderNav(){
 var h='';
 CENTERS.forEach(function(c){
  var ps=PAGES.filter(function(p){return p.center===c}); if(!ps.length)return;
  h+='<div class="grp'+(closedGroups[c]?" closed":"")+'"><h4><button onclick="toggleGroup(\''+c+'\')" aria-expanded="'+(!closedGroups[c])+'"><span class="chev">▾</span>'+c+"</button></h4>"+
   '<div class="grp-items">'+ps.map(function(p){
    return '<button class="navitem '+(p.id===cur?"on":"")+'" '+(p.id===cur?'aria-current="page"':"")+
     ' onclick="go(\''+p.id+'\')"><span class="nic" aria-hidden="true">'+p.icon+"</span><span>"+p.name+"</span></button>"}).join("")+"</div></div>";
 });
 $("#sideNav").innerHTML=h;
 var tabs=[["command","⌂","指挥"],["market","◈","市场"],["pick","◎","选股"],["radar","◉","雷达"],["more","☰","更多"]];
 $("#bottomNav").innerHTML=tabs.map(function(t){return '<button class="'+(t[0]===cur?"on":"")+'" aria-label="'+t[2]+'" '+(t[0]===cur?'aria-current="page"':"")+' onclick="bottomGo(\''+t[0]+'\')"><b aria-hidden="true">'+t[1]+"</b>"+t[2]+"</button>"}).join("");
}
function toggleGroup(c){closedGroups[c]=!closedGroups[c];renderNav()}
function bottomGo(id){
 if(id==="more"){
  var h="<h2>全部中心</h2>";
  CENTERS.forEach(function(c){
   var ps=PAGES.filter(function(p){return p.center===c});if(!ps.length)return;
   h+='<p class="hint" style="margin:14px 0 4px">'+c+"</p>"+ps.map(function(p){
    return '<button class="navitem" onclick="closeSheet();go(\''+p.id+'\')"><span class="nic" aria-hidden="true">'+p.icon+"</span><span>"+p.name+"</span></button>"}).join("");
  });
  openSheet(h);return}
 go(id);
}
function head(p,note){
 var hasBack=(typeof returnStack!=="undefined"&&returnStack.length)||navStack.length;
 var back=(hasBack&&cur!=="command")?'<button class="btn ghost sm" onclick="goBack()" aria-label="返回上一页">‹ 返回</button>':"";
 return '<div class="pagehead">'+back+'<h1>'+p.name+'</h1>'+tag("只读联调","warn")+'</div><p class="subnote">'+note+'</p>'}
function fmtDateCN(iso){var p=String(iso).split("-");
 if(p.length===3)return p[0]+"年"+parseInt(p[1],10)+"月"+parseInt(p[2],10)+"日";
 if(p.length===2)return p[0]+"年"+parseInt(p[1],10)+"月";
 return iso+"年"}
function fmtDateShort(iso){var p=String(iso).split("-");
 if(p.length===3)return parseInt(p[1],10)+"月"+parseInt(p[2],10)+"日";
 return fmtDateCN(iso)}
function maOf(data,k,idx){if(idx<k-1)return null;var s=0;for(var j=0;j<k;j++){if(data[idx-j].partial)return null;s+=data[idx-j].c;}return s/k}
function kZoomSet(delta){
 var n=kPeriod==="day"?36:kPeriod==="month"?24:14;
 var cur=kZoom||n;kZoom=Math.max(10,Math.min(n,cur+delta));redrawKlines();
}
function kToggleMA(k){kMAoff[k]=!kMAoff[k];redrawKlines()}
function fmtVol(wanShou){
 if(!Number.isFinite(wanShou))return "未知";
 var shares=Math.round(wanShou*1000000);
 if(shares>=1e8)return (shares/1e8).toFixed(2)+" 亿股";
 if(shares>=1e4)return (shares/1e4).toFixed(2)+" 万股";
 return shares+" 股";
}
function kDate(absIdx){return genSeries(kPeriod).dates[absIdx]}
function candleMetrics(bar){
 function value(x,unit){return Number.isFinite(x)&&x>=0?x.toLocaleString('zh-CN',{maximumFractionDigits:3})+unit:'未知'}
 var volume=bar.volumeStatus==='conflict'?'量纲冲突，待核对':bar.volumeStatus==='invalid'?'数值异常':
   bar.volumeStatus==='unknown-unit'?'单位未核实':value(bar.volumeShares,' 股');
 var lots=bar.volumeShares!=null&&['lots','手'].includes(bar.volumeUnit)?'（'+value(bar.volume,' 手')+'）':'';
 var status=bar.amountStatus;
 var amount=status==='reported'?value(bar.amount,' 元')+'（实报）':
   status==='conflict'?'未知（量额或口径冲突，待核对）':status==='invalid'?'未知（数值异常）':
   status==='estimate'?'未知（收盘价×成交量估算 '+value(bar.estimated,' 元')+'，未作实报）':
   status==='unverified-zero'?'未知（无法核对零值）':status==='unknown-unit'?'未知（币种未核实）':
   status==='unknown-method'?'未知（口径未核实）':'未知';
 return ' · 精确量 '+volume+lots+' · 成交额 '+amount+(kPeriod==='day'?' · 换手 '+value(bar.turnover,'%'):'')+
  (bar.partial?' · 周期未完整，均量暂缺':' · 5/10/20 期均量（股） '+[0,1,2].map(function(i){return value(bar.vm?.[i],'')}).join(' / '));
}
function drawKline(hostId,readId,full){
 var host=$(hostId||"#kline");if(!host)return;
 var srs=genSeries(kPeriod),data=srs.data,n=srs.n,total=srs.total,q=stockQuote();
 var show=kZoom&&kZoom<n?kZoom:n,off=total-show,view=data.slice(off);
 function maVal(k,idx){return maOf(data,k,idx)}
 var MAS=[["MA5",5,"var(--ma5)"],["MA10",10,"var(--ma10)"],["MA20",20,"var(--ma20)"],["MA60",60,"var(--ma60)"]];
 var legend='<div class="kline-legend" role="group" aria-label="均线图例，可点显隐">'+MAS.map(function(m){
  var v=maVal(m[1],total-1);
  return '<button class="legend-btn '+(kMAoff[m[0]]?"off":"")+'" style="--c:'+m[2]+'" onclick="kToggleMA(\''+m[0]+'\')" aria-pressed="'+(!kMAoff[m[0]])+'"><i></i>'+
   m[0]+" "+(v===null?"—":v.toFixed(2))+"</button>"}).join("")+
  (full?"":'<span class="sp" style="flex:1"></span>'+
  '<button class="btn ghost xs" onclick="kZoomSet(-6)" aria-label="放大K线">放大</button>'+
  '<button class="btn ghost xs" onclick="kZoomSet(6)" aria-label="缩小K线">缩小</button>'+
  '<button class="btn ghost xs" onclick="kZoom=0;redrawKlines()">重置</button>')+'</div>';
 /* 按容器实测尺寸绘制：先渲染图例量其实际高度（窄屏会换行），
    全屏时图表高度=可用高度-图例-图注-读数行，横屏/竖屏/桌面均完整显示不裁切 */
 host.innerHTML=legend;
 var legendH=host.firstChild?host.firstChild.offsetHeight+8:48;
 var hostW=host.clientWidth||372,W,H;
 if(full){
  var bodyEl=host.parentElement,availH=bodyEl?bodyEl.clientHeight:520;
  var readEl=bodyEl?bodyEl.querySelector(".kline-read"):null;
  var readH=readEl?Math.max(readEl.offsetHeight,hostW<380?74:40)+6:28;
  /* 按实际宽高重布局：宽=容器实宽，高=可用高-图例-图注预留-读数行，
     竖屏全屏/图内横屏/设备横屏均充分利用空间不留大空白、不横滚裁切 */
  W=Math.max(260,Math.floor(hostW));
  var footReserve=W<380?48:availH<460?24:(W<560?58:24);
  H=Math.max(150,Math.floor(availH-legendH-footReserve-readH));
 }else{
  W=Math.max(280,Math.floor(hostW));
  H=W<560?Math.round(W*1.22):Math.round(Math.min(430,Math.max(340,W*0.5)));
 }
 var narrow=W<560;
 var padL=8,padR=narrow?50:66;
 /* 标签专用标注带：位于价格区上方独立预留（横屏小高度1层、其余2层），
    历史信号/策略命中/趋势确认标签只在带内分层排布，永不遮挡蜡烛、均线、
    价格刻度与日期刻度；缩放/横竖屏/切周期重绘时按新尺寸重新计算 */
 var labelLanes=H<240?1:2,top=8+labelLanes*15+4;
 /* 价格区 / 量柱区 / 日期刻度区三段独立预留，横屏小高度下量柱不与日期重叠 */
 var dateBand=18,volGap=H<240?14:17,plotAvail=H-top-dateBand-volGap;
 var ph=Math.round(plotAvail*0.80),vh=plotAvail-ph,vtop=top+ph+volGap;
 var fs=narrow?11:12;

 var hi=Math.max(...view.map(d=>d.h)),lo=Math.min(...view.map(d=>d.l));
 const margin=(hi-lo)*0.04||0.01;hi+=margin;lo-=margin;
 var vols=view.map(d=>d.v).filter(Number.isFinite),vmax=vols.length?Math.max(...vols):null;
 var X=function(i){return padL+(W-padL-padR)*(i+0.5)/show},Y=function(p){return top+ph*(hi-p)/(hi-lo)};
 var bw=Math.max(3,(W-padL-padR)/show*0.55),s="";
 var _lastY=Y(view[show-1].c);
 for(var g=0;g<=4;g++){var p=lo+(hi-lo)*g/4,y=Y(p);
  s+='<line x1="'+padL+'" x2="'+(W-padR)+'" y1="'+y+'" y2="'+y+'" stroke="var(--line)" stroke-opacity=".35"/>'+
  (Math.abs(y-_lastY)<13?"":'<text x="'+(W-padR+6)+'" y="'+(y+4)+'" fill="var(--muted)" font-size="'+fs+'">'+p.toFixed(2)+"</text>")}
 var clipId="kClip"+(full?"F":"I");
 s+='<defs><clipPath id="'+clipId+'"><rect x="'+padL+'" y="'+top+'" width="'+(W-padL-padR)+'" height="'+ph+'"/></clipPath></defs><g clip-path="url(#'+clipId+')">';
 MAS.forEach(function(m){
  if(kMAoff[m[0]])return;var pts=[];
  for(var i=0;i<show;i++){var v=maVal(m[1],off+i);if(v!==null)pts.push(X(i).toFixed(1)+","+Y(v).toFixed(1))}
  if(pts.length>1)s+='<polyline points="'+pts.join(" ")+'" fill="none" stroke="'+m[2]+'" stroke-width="1.6"/>';
 });
 s+="</g>";
 view.forEach(function(d,i){var up=d.c>=d.o,col=up?"var(--up)":"var(--down)",x=X(i);
  s+='<line x1="'+x+'" x2="'+x+'" y1="'+Y(d.h)+'" y2="'+Y(d.l)+'" stroke="'+col+'"/>';
  s+='<rect x="'+(x-bw/2)+'" y="'+Y(Math.max(d.o,d.c))+'" width="'+bw+'" height="'+Math.max(1.5,Math.abs(Y(d.o)-Y(d.c)))+'" fill="'+col+'"/>';
  if(d.v!==null)s+='<rect x="'+(x-bw/2)+'" y="'+(vtop+vh*(1-d.v/(vmax||1)))+'" width="'+bw+'" height="'+(vh*d.v/(vmax||1))+'" fill="'+col+'" opacity=".65"/>'});
 function kTextW(t){var w=8;for(var ci=0;ci<t.length;ci++)w+=t.charCodeAt(ci)>127?11:6.5;return w}
 var last=view[show-1];
 var lastTagY=Math.max(top+10,Math.min(top+ph-10,Y(last.c)));
 s+='<line x1="'+padL+'" x2="'+(W-padR)+'" y1="'+Y(last.c)+'" y2="'+Y(last.c)+'" stroke="var(--accent)" stroke-dasharray="2 4" opacity=".7"/>'+
  '<rect x="'+(W-padR+2)+'" y="'+(lastTagY-10)+'" width="'+(padR-4)+'" height="20" rx="4" fill="var(--accent)"/>'+
  '<text x="'+(W-padR+padR/2)+'" y="'+(lastTagY+4)+'" fill="#03202b" font-size="'+fs+'" font-weight="700" text-anchor="middle">'+last.c.toFixed(2)+"</text>";
 /* 量柱区独立分隔线 + 量峰值标签置于间隔带，不压量柱、不碰日期刻度 */
 s+='<line x1="'+padL+'" x2="'+(W-padR)+'" y1="'+(vtop-2)+'" y2="'+(vtop-2)+'" stroke="var(--line)" stroke-opacity=".45"/>'+
  '<text x="'+(padL+2)+'" y="'+(vtop-5)+'" fill="var(--muted)" font-size="'+fs+'">成交量（峰值 '+fmtVol(vmax)+'）</text>';
 var ticks=narrow?4:6,prevTickEnd=-1e9;
 for(var xi=0;xi<ticks;xi++){var idx=Math.round(xi*(show-1)/(ticks-1));
  var dl=fmtDateShort(kDate(off+idx)),dtw=kTextW(dl);
  var tx=Math.max(padL+dtw/2,Math.min(W-padR-dtw/2,X(idx)));
  if(tx-dtw/2<prevTickEnd+6)continue; /* 刻度互不重叠，密集时跳过 */
  prevTickEnd=tx+dtw/2;
  s+='<text x="'+tx+'" y="'+(H-6)+'" fill="var(--muted)" font-size="'+fs+'" text-anchor="middle">'+dl+"</text>"}
 s+='<line class="kCrossV" y1="'+top+'" y2="'+(vtop+vh)+'" stroke="var(--muted)" stroke-dasharray="3 3" style="display:none"/>'+
  '<line class="kCrossH" x1="'+padL+'" x2="'+(W-padR)+'" stroke="var(--muted)" stroke-dasharray="3 3" style="display:none"/>';
 host.innerHTML=legend+'<div class="chart-wrap"><svg class="kSvg" viewBox="0 0 '+W+" "+H+
  '" width="100%" style="height:auto;display:block;touch-action:pan-y" role="img" aria-label="K线图（前复权），长按或移动查看十字线读数">'+s+"</svg>"+
  '<div class="chart-tip kTip"></div></div>'+
 '<p class="chart-foot">前复权 · '+q.perName+'线 · '+fmtDateCN(q.date)+' · 仅显示已取得的成交量。'+(view.some(d=>d.partial)?'含截断或缺交易日的周期，仅展示区间量价，不能视为完整周期。':'')+'</p>';
 var kr=$(readId||"#kread");
 if(kr)kr.textContent=full
  ?"末根 "+fmtDateShort(q.date)+" 开 "+last.o.toFixed(2)+" 高 "+last.h.toFixed(2)+" 低 "+last.l.toFixed(2)+
   " 收 "+last.c.toFixed(2)+" "+q.arrow+" 量 "+fmtVol(last.v)
  :"末根读数 · "+fmtDateCN(q.date)+" 开 "+last.o.toFixed(2)+" 高 "+last.h.toFixed(2)+" 低 "+last.l.toFixed(2)+
   " 收 "+last.c.toFixed(2)+" "+q.arrow+" 量 "+fmtVol(last.v);
 if(kr)kr.textContent+=candleMetrics(last);
 var svg=host.querySelector(".kSvg"),tip=host.querySelector(".kTip"),
     cv=host.querySelector(".kCrossV"),ch=host.querySelector(".kCrossH"),longPressed=false,pressTimer=null;
 function showAt(clientX,clientY){
  if(!svg.isConnected)return;
  var matrix=svg.getScreenCTM();if(!matrix)return;
  var ratio=new DOMPoint(clientX,clientY).matrixTransform(matrix.inverse()).x/W;
  var i=Math.max(0,Math.min(show-1,Math.floor((ratio*W-padL)/(W-padL-padR)*show)));
  var d=view[i],prevC=(off+i>0&&!d.partial&&!data[off+i-1].partial)?data[off+i-1].c:null,chg=prevC?(d.c-prevC)/prevC*100:null; /* 涨跌幅对前收，与首屏口径一致 */
  cv.setAttribute("x1",X(i));cv.setAttribute("x2",X(i));cv.style.display="";
  ch.setAttribute("y1",Y(d.c));ch.setAttribute("y2",Y(d.c));ch.style.display="";
  var maTxt=MAS.map(function(m){var v=maVal(m[1],off+i);return m[0]+" "+(v===null?"—":v.toFixed(2))}).join(" · ");
  tip.innerHTML=fmtDateCN(kDate(off+i))+"（"+q.perName+"线 · 前复权）<br>开 "+d.o.toFixed(2)+" 高 "+d.h.toFixed(2)+"<br>低 "+d.l.toFixed(2)+" 收 "+d.c.toFixed(2)+
   "<br>本根涨跌 "+(chg==null?"未知":(chg>=0?"▲+":"▼")+chg.toFixed(2)+"%")+"<br>量 "+fmtVol(d.v)+"<br>"+maTxt;
  tip.style.display="block";tip.style.left="0px";tip.style.top="0px";
  var tipW=tip.offsetWidth||200,tipH=tip.offsetHeight||120;
  /* 浮窗避让：按选中蜡烛位置自动换向——蜡烛在右半区浮窗放左侧、
     在下半区放上方，始终不遮挡当前蜡烛且不出图表边界 */
  var r={width:svg.clientWidth,height:svg.clientHeight};
  var px=X(i)/W*r.width,py=Y(d.c)/H*r.height;
  var tx=px>r.width/2?px-tipW-16:px+16;
  var ty=py>r.height/2?py-tipH-14:py+14;
  tip.style.left=Math.max(0,Math.min(r.width-tipW-4,tx))+"px";
  tip.style.top=Math.max(0,Math.min(r.height-tipH-4,ty))+"px";
  if(kr)kr.textContent="行情读数 · "+fmtDateCN(kDate(off+i))+" 开 "+d.o.toFixed(2)+" 高 "+d.h.toFixed(2)+" 低 "+d.l.toFixed(2)+
   " 收 "+d.c.toFixed(2)+" "+(chg==null?"未知":(chg>=0?"▲+":"▼")+chg.toFixed(2)+"%")+" 量 "+fmtVol(d.v)+candleMetrics(d);
 }
 svg.addEventListener("pointerdown",function(e){
  longPressed=false;
  if(e.pointerType==="mouse"){showAt(e.clientX,e.clientY);return}
  pressTimer=setTimeout(function(){longPressed=true;showAt(e.clientX,e.clientY)},320);
 });
 svg.addEventListener("pointermove",function(e){
  if(e.pointerType==="mouse"||longPressed)showAt(e.clientX,e.clientY);
 });
 ["pointerup","pointercancel","pointerleave"].forEach(function(ev){
  svg.addEventListener(ev,function(){clearTimeout(pressTimer)})});
}
