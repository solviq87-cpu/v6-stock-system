'use strict';
const {requestResearchBytes}=require('../core/research-curl-bytes');
const {fetchResearchHistory,sinaSymbol,blockedHistory,historyRowsMatch}=require('./public-history-fallback');
const {isPublicAshareSymbol}=require('../core/public-stock-history');
const {isAShareCalendarDate}=require('../core/a-share-calendar');
const {fetchHithinkHistory,declarationsMatch,SOURCE:HITHINK}=require('../core/hithink-history');
const {dailyFlowReceipt}=require('../core/market-evidence-quality');
const {reviewFlags}=require('../../analysis');

function numeric(value){
 if(typeof value==='number')return Number.isFinite(value)?value:null;
 if(typeof value!=='string'||!/^[-+]?\d+(?:\.\d+)?$/.test(value))return null;
 const n=Number(value);return Number.isFinite(n)?n:null;
}
async function fetchCloseFlow(code,day,{request=requestResearchBytes,clock=Date.now,expectedClose,expectedAmountYuan}={}){
 if(!isPublicAshareSymbol(code)||!isAShareCalendarDate(day))return null;
 const startedAt=clock();
 if(!Number.isSafeInteger(startedAt)||startedAt<Date.parse(day+'T15:00:00+08:00'))return null;
 if(expectedClose!==undefined&&(!Number.isFinite(expectedClose)||expectedClose<=0))return null;
 const exchange=/^6/.test(code)?'1':'0';
 const east='https://push2his.eastmoney.com/api/qt/stock/fflow/daykline/get?secid='+exchange+'.'+code+'&lmt=12&klt=101&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65&ut=b2884a393a59ad64002292a3e90d46a5';
 const sina='https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_qsfx_zjlrqs?daima='+(exchange==='1'?'sh':'sz')+code+'&page=1&num=6&sort=opendate&asc=0';
 // The two vendors use different order-size classifications. Preserve the
 // provider with the value so their measures cannot be added or averaged.
 for(const [url,provider] of [[east,'东方财富主力净流入'],[sina,'新浪主力净流入（超大单口径）']]){
  if(url===sina&&!sinaSymbol(code))continue;
  try{
   const {raw,status}=await request(url,{timeoutMs:6500,maxBytes:256*1024});
   if(status!==undefined&&status!==200)continue;
   const data=JSON.parse(raw.toString('utf8'));
   let amount,price,layers,flowBasisYuan;
   if(url===east){
    if(data.rc!==0||data.data?.code!==code||String(data.data.market)!==exchange||
       !Array.isArray(data.data.klines)||!historyRowsMatch(code,'eastmoney',[data,data.data]))continue;
    const rows=data.data.klines.map(s=>String(s).split(',')).filter(r=>r[0]===day);
    if(rows.length!==1||rows[0].length!==15)continue;
    layers=[data,data.data];
    amount=numeric(rows[0][1]);price=numeric(rows[0][11]);
   }else{
    if(!Array.isArray(data))continue;
    const rows=data.filter(r=>r?.opendate===day),row=rows[0];
    if(rows.length!==1||!historyRowsMatch(code,'sina',[row]))continue;
    // Sina often omits the symbol in the response. In that case require
    // the fixed request identity AND an independently held closing price.
    if(row.daima==null?expectedClose===undefined:row.daima!==(exchange==='1'?'sh':'sz')+code)continue;
    layers=[row];
    amount=numeric(row.r0_net);price=numeric(row.trade);
    // 新浪日级主力为 r0。保留缺占比的旧回包。非零净额仅在独立成交额
    // 可证明占比小于日级样本八位小数的半个末位时，才兼容占比舍入到零。
    if(Object.hasOwn(row,'r0_ratio')){
     const ratio=numeric(row.r0_ratio);
     if(ratio===null||Math.abs(ratio)>1||amount===null)continue;
     if(Math.sign(amount)!==Math.sign(ratio)){
      const digits=Math.max(8,String(row.r0_ratio).split('.')[1]?.length??0);
      if(ratio!==0||!Number.isFinite(expectedAmountYuan)||expectedAmountYuan<=0||expectedAmountYuan>1e14||
         Math.abs(amount)/expectedAmountYuan>=0.5*10**-digits)continue;
      flowBasisYuan=expectedAmountYuan;
     }
    }
   }
   if(amount===null||expectedClose!==undefined&&price!==expectedClose)continue;
   const flowKnownAt=clock();
   if(!Number.isSafeInteger(flowKnownAt)||flowKnownAt<startedAt)return null;
   const receipt=dailyFlowReceipt(layers,{day,provider:url===east?'eastmoney':'sina',code,amount,receivedAt:flowKnownAt});
   if(!receipt||receipt.partial)continue;
   return {code,day,mainInflow:amount,flowSource:provider,flowKnownAt,...(flowBasisYuan?{flowBasisYuan}:{}),...(price>0?{flowClose:price}:{})};
  }catch{/* Retry the independent domestic source. */}
 }
 return null;
}
function historyEnabled(){
 // Explicit environment settings, including an empty key, take precedence.
 if(process.env.HITHINK_FINANCE_API_KEY!==undefined)
  return process.env.HITHINK_FINANCE_ENABLED==='1'&&Boolean(process.env.HITHINK_FINANCE_API_KEY);
 return process.env.HITHINK_FINANCE_ENABLED==='1'&&Boolean(require('../core/hithink-credential').readHithinkKey());
}
async function fetchCloseFlags(code,day,{history=fetchResearchHistory,clock=Date.now,
 canUseHithink=()=>true,hithinkEnabled,
 hithinkHistory=(input,options)=>fetchHithinkHistory(input,{...options,canUseHithink})}={}){
 if(!isPublicAshareSymbol(code)||!isAShareCalendarDate(day))return null;
 const cutoff=Date.parse(day+'T15:10:00+08:00'),startedAt=clock();
 if(!Number.isSafeInteger(startedAt)||startedAt<cutoff)return null;
 const input={symbol:code,historyDays:30,provider:'auto'};
 let result=await history(input);
 // Existing providers retain priority. Only an explicit operator opt-in permits
 // the credentialed official fallback; never replace a populated or adverse receipt.
 if(blockedHistory(result,code))return null;
 if(!result?.stock?.bars?.length&&canUseHithink()===true&&(hithinkEnabled??historyEnabled())){
  const candidate=await hithinkHistory(input,{clock});
  if(candidate?.status==='observed-unverified'&&candidate.provider==='hithink-finance'&&
     candidate.stock?.provider===candidate.provider&&candidate.researchOnly===true&&candidate.canTrade===false&&
     candidate.canNotify===false&&candidate.verifiedLive===false&&!blockedHistory(candidate,code))result=candidate;
 }
 const stock=result?.stock,now=clock();
 if(!Number.isSafeInteger(now)||now<startedAt||typeof stock?.provider!=='string'||!stock.provider.trim())return null;
 if(!historyRowsMatch(code,stock.provider,[result,stock,result.provenance].filter(v=>v!=null)))return null;
 if(result?.status!=='observed-unverified'||result.priceBasis!=='unadjusted'||stock?.symbol!==code||!Array.isArray(stock?.bars)||
   !Number.isSafeInteger(result.retrievedAt)||result.retrievedAt<cutoff||result.retrievedAt>now)return null;
 // Ignore later sessions, but never shorten the requested window by dropping
 // a conflicting or not-yet-known bar inside it.
 if(stock.bars.some(b=>!isAShareCalendarDate(b?.date)))return null;
 const bars=stock.bars.filter(b=>b.date<=day);
 if(stock.provider===HITHINK&&([result,stock,result.provenance].some(r=>r!=null&&
    !declarationsMatch(r,code,result.retrievedAt,{daily:true}))||
    bars.some(b=>!declarationsMatch(b,code,result.retrievedAt,{daily:true,day:b.date}))))return null;
 if(!historyRowsMatch(code,stock.provider,bars)||bars.some(b=>
    !Number.isSafeInteger(b.knownAt)||
    b.knownAt<Date.parse(b.date+'T15:00:00+08:00')||b.knownAt>result.retrievedAt))return null;
 if(bars.at(-1)?.date!==day||bars.some((b,i)=>i>0&&b.date<=bars[i-1].date||!Number.isFinite(b.close)||b.close<=0||!Number.isFinite(b.high)||b.high<b.close))return null;
 const flags=reviewFlags(bars,bars.at(-1).close);
 return flags?{code,day,aboveMa5:flags.aboveMa5,breakHigh:flags.brokeHighHold,barSource:stock.provider,barKnownAt:result.retrievedAt}:null;
}
module.exports={fetchCloseFlow,fetchCloseFlags};
