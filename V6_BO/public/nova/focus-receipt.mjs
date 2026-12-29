// One projection for both diagnostic pages. Each source keeps its own request
// denominator. These are observation receipts, never trading authorizations.
const num=(n,u='')=>Number.isFinite(n)?n.toLocaleString('zh-CN',{maximumFractionDigits:4})+u:'未知';
const stamp=t=>Number.isSafeInteger(t)&&t>0&&t<=8e15?new Date(t+28800000).toISOString().slice(0,19).replace('T',' '):'时点未知';
const heading=title=>({title}),note=message=>({message}),kv=rows=>({rows});
export function windowCounts(d,q){
   const count=v=>Number.isSafeInteger(v)&&v>=0;
   if(!q)return null;
   if((Object.hasOwn(q,'pairedBatches')||Object.hasOwn(q,'pairedEmpty'))&&
      (!count(q.pairedBatches)||!count(q.pairedEmpty)||q.pairedEmpty>q.pairedBatches||q.pairedBatches>q.batches))return null;
   const extensions=['notDispatched','withheld','blockedByDispute','consecutiveUnavailable'];
   const legacy=extensions.every(key=>!Object.hasOwn(q,key));
   const extension=key=>Object.hasOwn(q,key)?q[key]:0;
   const notDispatched=extension('notDispatched'),withheld=extension('withheld');
   const blockedByDispute=extension('blockedByDispute'),consecutiveUnavailable=extension('consecutiveUnavailable');
   const reasons=[q.inWindow,q.conflict,q.staleAtReceipt,q.expiredWaiting,q.invalid,q.noRow,q.unavailable,notDispatched,withheld];
   const auditable=q.requested-q.unavailable-notDispatched-withheld;
   const coverage=auditable>0?Math.round(10000*q.inWindow/q.requested)/100:null;
   if((!legacy&&extensions.some(key=>!Object.hasOwn(q,key)))||!count(q.batches)||q.batches<1||q.batches>128||!count(q.requested)||q.requested===0||
      !count(q.asOf)||!q.asOf||q.asOf>8e15||!count(d.at)||q.asOf>d.at||
      !count(q.consecutiveEmpty)||q.consecutiveEmpty>q.batches||
      !count(blockedByDispute)||blockedByDispute>q.conflict||!count(consecutiveUnavailable)||consecutiveUnavailable>q.consecutiveEmpty||
      !reasons.every(count)||reasons.reduce((sum,n)=>sum+n,0)!==q.requested||
      (coverage!==q.coveragePct&&!(legacy&&coverage===null&&q.coveragePct===0)))
    return null;
   return {legacy,notDispatched,withheld,blockedByDispute,consecutiveUnavailable,auditable,coverage};
   }
export function focusReceipt(d,provider){
   if(!['tencent','eastmoney'].includes(provider))return [];
   const history=d.backoff?.focusQuotes?.[provider],count=v=>Number.isSafeInteger(v)&&v>=0;
   const period=history?.currentSession;
   const sourceHealth=()=>{
    const all=d.backoff?.marketRequests;
    if(!Array.isArray(all))return null;
    const matches=all.filter(x=>x?.provider===provider);
    const m=matches.length===1?matches[0].measurement:null;
    if(!m?.historyCircuit)return m?.circuitScope==='shared-provider-directory'?note('共享熔断记录不可读，状态待核。'):null;
    if(m.provider!==provider)return note('来源与熔断记录不匹配，状态待核。');
    const describe=c=>{
     if(!c||typeof c.probing!=='boolean'||![c.openings,c.recoveries,c.refused].every(count)||
        c.recoveries>c.openings||!count(d.at)||!(c.resumeAt===null?!c.probing:count(c.resumeAt)&&c.resumeAt>0))
       return '待核';
     const state=c.probing?'试读中':c.resumeAt===null?'未熔断':c.resumeAt>d.at?'暂停':'等待试读';
     return state+'，累计熔断 '+num(c.openings)+' 次，拦截 '+num(c.refused)+' 次，恢复 '+num(c.recoveries)+' 次';
    };
    return [kv([['供应商整体',describe(m.circuit)],['历史行情接口',describe(m.historyCircuit)]]),
      note((m.circuitScope==='shared-provider-directory'?'熔断、恢复按同目录进程共享，拦截仅计本进程。':'仅统计本进程的故障退避。')+
        '历史接口单独暂停时，实时行情仍须遵守公共限频和冷却。')];
   };
   const route=()=>{
    const r=history?.lastRoute;
    if(!r)return null; // Older publications did not record the routing decision.
    const names={eastmoney:'东方财富',tencent:'腾讯'};
    const reasons={'insufficient-history':'主备任一路不足三批','expired-primary-history':'主源历史已超时',
     'outside-session':'不在连续竞价窗口','backup-timing-unverified':'备用源收件或时效未通过',
     'paired-recovery-unverified':'未满足连续三批同样本接管条件','three-paired-recoveries':'连续三批同样本接管条件通过'};
    if(!historyCounts||!count(r.selectedAt)||!r.selectedAt||r.publishedAt!==history.asOf||
       r.selectedAt>r.publishedAt||typeof r.samePublicSample!=='boolean'||
       !Object.hasOwn(names,r.first)||!Object.hasOwn(reasons,r.reason)||
       (r.first==='tencent')!==(r.reason==='three-paired-recoveries'))
      return note('来源调序回执不完整，首选来源待核。');
    const next=d.backoff.focusPricePreference;
    return [heading('重点股 · 来源调序'),kv([['最近一批首选',names[r.first]],['选择时点',stamp(r.selectedAt)],
      ['选择依据',reasons[r.reason]],['本批主备公开样本相同',r.samePublicSample?'是':'否'],
      ['读取时建议首选',Object.hasOwn(names,next)?names[next]:'未知']]),
      note('首选是请求顺序，不代表成功取价。调序依据取自此前批次。')];
   };
   const sessionLabel=heading('重点股 · 本时段');
   const session=()=>{
    if(d.focusRuntime?.isolated===true)return [sessionLabel,note('隔离预览已关闭定时采集，无法核验重点股实时覆盖。')];
    if(!period)return [sessionLabel,note('当前未确认连续竞价时段，实时覆盖待核。')];
    const {readAt,day,window,latest,receiptDelayMs:r}=period;
    const rejected=[sessionLabel,note('本时段时点或股次不一致，实时覆盖待核。')];
    const limit=d.focusRuntime?.readAt??d.at;
    const within=at=>{
     if(!count(at)||at<1||at>8e15||stamp(at).slice(0,10)!==day)return false;
     const time=stamp(at).slice(11,16);
     return window==='morning-continuous-window'?time>='09:30'&&time<'11:30':
       window==='afternoon-continuous-window'&&time>='13:00'&&time<'14:57';
    };
    if(!within(readAt)||!count(limit)||!count(d.at)||readAt<d.at||readAt>limit||
       !count(period.batches)||period.batches>history.batches||period.requested>history.requested)return rejected;
    if(!period.batches||!latest)return [sessionLabel,note('本时段没有可核对的最新批次，实时覆盖未知。')];
    if(!historyCounts||!periodCounts)return rejected;
    const {requested,auditable,eligible15s}=latest;
    if(!within(period.asOf)||period.asOf>readAt||period.asOf!==history.asOf||
       ![requested,auditable,eligible15s,period.requested,period.timing?.eligible,r?.count].every(count)||
       !requested||requested>period.requested||auditable>requested||eligible15s>auditable||
       eligible15s>period.timing.eligible||period.timing.eligible>period.inWindow||
       (eligible15s&&readAt-period.asOf>15000)||r.count!==period.timing.eligible||
       (r.count?(!count(r.min)||!count(r.max)||r.min>r.max||r.max>15000):r.min!==null||r.max!==null))return rejected;
    const rows=[];
    const limited=Object.hasOwn(latest,'expiredBySource');
    if(limited&&!period.latestAges)return rejected;
    if(Object.hasOwn(period,'latestAges')){
     const {receiptAgeMs:a,sourceAgeMs:b,receiptsOver10s:late}=period.latestAges||{};
     const valid=x=>count(x?.count)&&x.count<=auditable&&x.count<=period.timing.eligible&&
       (x.count?count(x.min)&&count(x.max)&&x.min>=readAt-period.asOf&&x.min<=x.max&&
        x.max<=readAt-period.asOf+15000&&(x.count!==1||x.min===x.max):x.min===null&&x.max===null);
     const split=(range,limit,over)=>count(over)&&over<=range.count&&(!range.count||
       (range.min>limit)===(over===range.count)&&(range.max>limit)===(over>0));
     if(!valid(a)||!valid(b)||a.count!==b.count||a.min>b.min||a.max>b.max||!split(a,10000,late))return rejected;
     const {sourceOver15s:over,effectiveLifetimeMs:life}=period.latestAges;
     if(limited!==Object.hasOwn(period.latestAges,'sourceOver15s')||
        limited!==Object.hasOwn(period.latestAges,'effectiveLifetimeMs'))return rejected;
     if(limited){
      const early=latest.expiredBySource,elapsed=readAt-period.asOf;
      // Lifetimes are inclusive offsets from publication. An expired short
      // receipt still has a raw age, until and after the ordinary 15 s bound.
      if(!count(early)||!split(b,15000,over)||early+over+eligible15s!==b.count||
         !b.count||life?.count!==b.count||!count(life.min)||!count(life.max)||life.min>life.max||
         life.min>15000+elapsed-b.max||life.max>15000+elapsed-b.min||
         life.count===1&&life.min!==life.max||!split(life,elapsed-1,eligible15s))return rejected;
      rows.push(['15 秒内已提前失效',num(early)],['源龄超过 15 秒',num(over)]);
     }else if(!split(b,15000,b.count-eligible15s))return rejected;
     const show=x=>x.count?num(x.min)+'–'+num(x.max,' 毫秒'):'未知';
     rows.push(['最近一批核对时钟数',num(a.count)],['最近一批距收件',show(a)],
       ['最近一批距源报价',show(b)],['距收件超过 10 秒',a.count?num(late):'未知']);
    }
    return [sessionLabel,kv([['核验时点',stamp(readAt)],['最近一批请求',num(requested)],
     ['最近一批可核对',num(auditable)],[limited?'15 秒内且未提前失效':'读取时仍在 15 秒内',auditable?num(eligible15s):'未知'],
     ['最近一批时效覆盖',auditable?num(Math.round(10000*eligible15s/requested)/100,'%'):'未知'],
     ['本时段接收延迟',r.count?num(r.min)+'–'+num(r.max,' 毫秒'):'未知'],...rows]),
     note('最近一批按该来源请求股数计算，按原报价时间复核。重复报价不算源时间推进。即时信号另核权限和证据。'),
     renderWindow(period,heading('本时段收件 · 最多 128 批'))];
   };
   const historyCounts=windowCounts(d,history),periodCounts=windowCounts(d,period);
   function renderWindow(q,label){
   if(!q||q.batches===0&&(q.requested===0||q.requested==null)&&q.asOf==null&&q.coveragePct==null)return [label,note('无可核实的重点股批次，覆盖率未知。')];
   const counts=q===history?historyCounts:periodCounts;
   if(!counts)return [label,note('时点或分母不一致，暂不显示覆盖率。')];
   const {legacy,notDispatched,withheld,blockedByDispute,consecutiveUnavailable,auditable,coverage}=counts;
   const rate=n=>auditable>0?num(Math.round(10000*n/q.requested)/100,'%'):'未知';
   const timing=()=>{
    const t=q.timing;
    const label=heading('重点股收件时效');
    if(t==null)return [label,note('回执未提供收件时效样本。')];
    const range=(r,min,max)=>r&&count(r.count)&&(r.count===0?r.min===null&&r.max===null:
     count(r.min)&&count(r.max)&&r.min>=min&&r.min<=r.max&&r.max<=max);
    const gap=t.receivedGapMs,advance=t.sourceAdvanceMs,delay=t.receiveDelayMs;
    if(![t.eligible,t.outsideSession,t.unverified,t.withoutPrevious,t.reusedReceipt,t.abnormalOrder,
       t.received5To10,t.sourceRepeated,t.advancedReceived5To10].every(count)||
       !range(gap,1,86400000)||!range(advance,1,86400000)||!range(delay,0,15000)||
       t.eligible+t.outsideSession+t.unverified!==q.inWindow||
       t.withoutPrevious+t.reusedReceipt+t.abnormalOrder+gap.count!==t.eligible||
       t.sourceRepeated+advance.count!==gap.count||advance.count!==delay.count||
       t.received5To10>gap.count||t.advancedReceived5To10>Math.min(t.received5To10,advance.count)||
       t.received5To10-t.advancedReceived5To10>t.sourceRepeated||
       (t.received5To10>0&&(gap.max<5000||gap.min>10000))||
       (gap.count>0&&gap.min>=5000&&gap.max<=10000&&t.received5To10!==gap.count)||
       (t.received5To10>0&&t.received5To10===gap.count&&(gap.min<5000||gap.max>10000)))
     return [label,note('收件时效样本不一致，读数待核。')];
    // Legacy ranges alone cannot split a mixed early/late population.
    const late=t.receivedOver10,early=gap.count-t.received5To10-late;
    if(late!==undefined&&(!count(late)||!count(early)||gap.count&&(
       (late>0)!==(gap.max>10000)||(early>0)!==(gap.min<5000)||
       (late===gap.count)!==(gap.min>10000)||(early===gap.count)!==(gap.max<5000))))
      return [label,note('收件时效样本不一致，读数待核。')];
    const split=n=>gap.count&&late!==undefined?num(n):'未知';
    const show=r=>r.count===0?'未知':r.min===r.max?num(r.min,' 毫秒'):num(r.min)+'–'+num(r.max,' 毫秒');
    return [label,kv([['定向时段有效股次',num(t.eligible)],['时段未核或不符',num(t.outsideSession)],
     ['其他时效证据未核',num(t.unverified)],['缺前一批同股同源样本',num(t.withoutPrevious)],
     ['重用同一收件回执',num(t.reusedReceipt)],['时点逆序或矛盾',num(t.abnormalOrder)],
     ['实收间隔样本',num(gap.count)],['实收间隔',show(gap)],['实收间隔不足 5 秒',split(early)],
     ['实收间隔 5–10 秒',gap.count?num(t.received5To10):'未知'],['实收间隔超过 10 秒',split(late)],
     ['源时间重复',gap.count?num(t.sourceRepeated):'未知'],['源时间推进',gap.count?num(advance.count):'未知'],
     ['源时间推进间隔',show(advance)],['5–10 秒内且源时间推进',gap.count?num(t.advancedReceived5To10):'未知'],
     ['推进样本接收延迟',show(delay)]]),
     note('按连续竞价相邻批次的同股同源原始回执统计。重复源时间可核对收件间隔。接收延迟为本次收件减源时间，仅统计源时间推进样本。以上读数用于采样核对，业务时效待实证。')];
   };
   return [label,kv([['最后发布核对',stamp(q.asOf)],['逻辑批次',num(q.batches)],['逻辑请求股次',num(q.requested)],['可核对股次',num(auditable)],
    ['发布时窗内股次',num(q.inWindow)],['15 秒时窗覆盖',num(coverage,'%')],['到达已过期',num(q.staleAtReceipt)],
    ['汇总等待过期',num(q.expiredWaiting)],['过期占比',rate(q.expiredWaiting+q.staleAtReceipt)],['因争议拦下股次',num(q.conflict)],
    ['其中因另一路争议拦下',num(legacy?null:blockedByDispute)],['争议拦下占比',rate(q.conflict)],['其他无效',num(q.invalid)],
    ['缺行',num(q.noRow)],['请求不可用股次',num(q.unavailable)],['未派发股次',num(legacy?null:notDispatched)],['已返回但受限撤下股次',num(legacy?null:withheld)],
    ['双源同名单批次',num(q.pairedBatches)],['其中两源均无时窗内报价',num(q.pairedEmpty)],
    ['连续无时窗内报价批次（含不可用）',num(q.consecutiveEmpty)],['连续不可核批次',num(legacy?null:consecutiveUnavailable)]]),
    (auditable===0?note('本窗口未取得可核对的来源回执，覆盖、过期和争议拦下占比均未知。'):null),
    note('比例以该来源全部逻辑请求股次为分母。腾讯仅补东财缺口时，两者的样本和批次窗各自独立。备用接管时按实际请求核对。比较来源表现须用同一批次和股票样本。时窗内仍需按具体用途核验。'),timing()];
   }
   return [route(),sourceHealth(),(history&&Object.hasOwn(history,'currentSession')||d.focusRuntime?session():null),
    renderWindow(history,[heading('重点股 · 最近最多 128 批'),note('历史批次可能跨交易时段，仅反映当时的收件情况。')])].flat(Infinity).filter(Boolean);
}

// Cross-checks have a different producer and denominator than monitor requests.
export function comparisonReceipt(d){
 const q=d.publicComparisons;
 const title=heading('多源核价 · 每只证券保留一次原判定');
 const missing=[title,note('缺少可核对的多源核价回执，冲突率未知。')];
 const valid=n=>Number.isSafeInteger(n)&&n>=0&&n<=60;
 if(!q||q.scope!=='retained-public-comparisons'||
    ![q.retained,q.compared,q.unknown,q.agreement,q.partial,q.ambiguous,q.conflict].every(valid)||
    q.retained!==q.compared+q.unknown||q.compared!==q.agreement+q.partial+q.ambiguous+q.conflict||
    q.conflictPct!==(q.compared?Math.round(10000*q.conflict/q.compared)/100:null))return missing;
 if(q.compared?(!Number.isSafeInteger(q.firstAt)||!Number.isSafeInteger(q.lastAt)||!Number.isSafeInteger(d.at)||
    q.firstAt<=0||q.lastAt<q.firstAt||q.lastAt>d.at||q.lastAt>8e15):q.firstAt!==null||q.lastAt!==null)return missing;
 return [title,kv([['留存证券',num(q.retained)],['无法比较',num(q.unknown)],['有效比较',num(q.compared)],
    ['全部一致',num(q.agreement)],['部分一致',num(q.partial)],['分组有歧义',num(q.ambiguous)],
    ['价格或时间冲突',num(q.conflict)],['核价冲突率',num(q.conflictPct,'%')]]),
    note(q.compared?'核价时点范围 '+stamp(q.firstAt)+' 至 '+stamp(q.lastAt)+'。':'没有可比较的核价样本。'),
    note('仅统计本进程留存的公共来源核价，可能跨交易日。冲突率以有效比较为分母，部分一致和分组歧义单列。来源独立性未认证。')];
}
