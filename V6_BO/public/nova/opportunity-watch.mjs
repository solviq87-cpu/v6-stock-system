import {h,button,dateTime,updateReadout} from './ui.js';
const input=(title,attrs)=>h('input',{'aria-label':title,...attrs});
const select=(title,values)=>h('select',{'aria-label':title},values.map(([v,k])=>h('option',{value:v},k)));
const label=(title,field)=>h('label',{class:'fy-field'},h('span',{},title),field);
const scopes={stock:'单只股票',focus:'全部自选',group:'已保存自选分组',sector:'行业板块',candidate:'动态候选池'};
const labels={entered:'条件刚成立',blocked:'风险或报价门禁失效',missing:'原批缺失',removed:'移出股票池',expired:'观察到期',cleared:'条件已解除'};
export function watchEditor(mutate,readGroups){
 const name=input('提醒名称',{maxlength:36}),scope=select('监控范围',Object.entries(scopes)),target=input('证券代码或板块名',{maxlength:80});
 const metric=select('观察指标',[['price','股价（元）'],['pct','涨跌幅（%）'],['turnover','换手率（%）']]);
 const op=select('阈值方向',[['>=','不低于'],['<=','不高于']]),val=input('触发阈值',{type:'number',step:'any'});
 const band=input('解除差值',{type:'number',min:0,step:'any',value:0}),seconds=input('持续确认秒数',{type:'number',min:0,max:300,value:0});
 const end=input('北京时间截止',{type:'datetime-local'}),rearm=input('允许重新触发',{type:'checkbox'}),output=h('p',{role:'status'}),rules=h('div');
 const group=select('已保存自选分组',[]);group.hidden=true;let request=0;
 scope.onchange=async()=>{
  const turn=++request;group.hidden=scope.value!=='group';target.disabled=['focus','candidate','group'].includes(scope.value);
  if(group.hidden)return;
  group.replaceChildren();output.textContent='正在读取原研究工作区分组…';
  try{const r=await readGroups();if(turn!==request)return;
   if(!r.ok||!Array.isArray(r.groups))throw Error('分组无法读取');
   group.replaceChildren(...r.groups.map(g=>h('option',{value:g.id},g.name)));output.textContent=r.groups.length?'':'原研究工作区尚无已保存分组';
  }catch(e){if(turn===request)output.textContent=e.message;}
 };
 const host=h('details',{class:'fy-details'},h('summary',{},'全池条件提醒'),h('div',{class:'fy-radar-controls'},
  label('提醒名称',name),label('范围',scope),label('代码或板块',target),group,label('指标',metric),op,label('阈值',val),label('解除差值（同单位）',band),
  label('持续秒数',seconds),label('北京时间截止',end),label('允许重新触发',rearm)),button('保存观察',async()=>{
   const until=Date.parse(end.value+':00+08:00');
   if(!name.value.trim()||!val.value||!Number.isFinite(until)||until<=Date.now()){output.textContent='请填写名称、阈值及未来的北京时间截止点。';return;}
   await mutate({action:'watch-save',watch:{name:name.value.trim(),scope:scope.value,target:scope.value==='group'?group.value:target.disabled?'':target.value.trim(),metric:metric.value,
    value:Number(val.value),op:op.value,unit:metric.value==='price'?'元':'%',band:Number(band.value),seconds:Number(seconds.value),end:until,rearm:rearm.checked}});
  }),output,rules);
 return {host,paint(items){if(!Array.isArray(items)){host.hidden=true;rules.replaceChildren();return;}host.hidden=false;
  updateReadout(rules,...items.map(w=>h('article',{class:'fy-item'},h('strong',{},w.name+' · '+scopes[w.scope]),
   h('p',{},[w.target,w.metric==='price'?'股价':w.metric==='pct'?'涨跌幅':'换手率',w.op,w.value+w.unit,'· 当前有效 '+w.active+' 只'].filter(Boolean).join(' ')),
   h('small',{},dateTime(w.end)+' 到期'),...(w.log||[]).slice(-4).reverse().map(e=>h('p',{},dateTime(e.at)+' · '+e.code+' · '+labels[e.kind])),
   button('取消观察',()=>mutate({action:'watch-remove',id:w.id}),'quiet'))));
 }};
}
