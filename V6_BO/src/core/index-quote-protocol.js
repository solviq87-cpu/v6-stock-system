'use strict';
function timestamp(s){if(!/^\d{14}$/.test(s))throw Error('报价时间无效');const iso=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6,8)+'T'+s.slice(8,10)+':'+s.slice(10,12)+':'+s.slice(12,14)+'+08:00',n=Date.parse(iso);if(!Number.isFinite(n)||new Date(n+28800000).toISOString().replace(/[-:T]/g,'').slice(0,14)!==s)throw Error('报价日期无效');return n;}
// Only the local reader can prove that its size limit was exceeded.
class BodyLimitError extends Error {}
async function boundedQuoteBody(response,limit){
 const header=response.headers?.get?.('content-length');
 const length=header==null?null:Number(header);
 if(header!=null&&(typeof header!=='string'||!/^\d+$/.test(header)||!Number.isSafeInteger(length)))throw Error('invalid-response');
 if(length!==null&&length>limit)throw new BodyLimitError('body-too-large');
 if(!response.body||typeof response.body[Symbol.asyncIterator]!=='function')throw Error('invalid-response');
 const chunks=[];let size=0;
 for await(const part of response.body){
  if(!(part instanceof Uint8Array))throw Error('invalid-response');
  size+=part.byteLength;if(size>limit)throw new BodyLimitError('body-too-large');chunks.push(Buffer.from(part));
 }
 const encoding=response.headers?.get?.('content-encoding');
 if(encoding!=null&&typeof encoding!=='string')throw Error('invalid-response');
 if(length!==null&&(!encoding||encoding.toLowerCase()==='identity')&&size!==length)throw Error('invalid-response');
 return Buffer.concat(chunks);
}
// Exchange-qualified symbols are authoritative. Tencent also sends a
// six-digit inner code. Its label can be absent on compact responses.
const indexNames={
  sh000001:['上证指数','上证综指','上证'],sz399001:['深证成指','深成指','深成'],
  sz399006:['创业板指','创业板指数','创业板'],sh000688:['科创50','科创50指数']
};
function matchesIndexLabel(symbol,name){
  return Object.hasOwn(indexNames,symbol)&&indexNames[symbol].includes(String(name).replace(/\s/g,''));
}
function matchesTencentIndex(symbol,fields){
  return fields[2]===symbol.slice(2)&&(!fields[1]||fields[1]==='0'||matchesIndexLabel(symbol,fields[1]));
}
  const symbols = { sh000001: '1.000001', sz399001: '0.399001', sz399006: '0.399006', sh000688: '1.000688' };
  const NAME = { '1.000001': '上证', '0.399001': '深成', '0.399006': '创业板', '1.000688': '科创50' };
const indexTarget='https://qt.gtimg.cn/q='+Object.keys(symbols).join(',');
function parseIndices(buf,receivedAt,batchQuoteAtPublication){
    const text = new TextDecoder('gbk').decode(buf);
    const re = /v_((?:sh|sz)\d{6})="([^"]*)"/g;
    const out = [], rejected = new Set();
    let m;
    while ((m = re.exec(text))) {
      const f = m[2].split('~');
      if(!matchesTencentIndex(m[1],f)){rejected.add(symbols[m[1]]);continue;}
      const code = symbols[m[1]], price = /^[+]?(?:\d+\.?\d*|\.\d+)$/.test(f[3]) ? Number(f[3]) : null;
      if (f.length > 32 && Number.isFinite(price) && price > 0 && code) {
        let quoteAt=null;
        try { quoteAt=timestamp(f[30]||''); } catch {}
        const observation=batchQuoteAtPublication({price,quoteSource:'tencent-index',quoteAt,receivedAt,canTrade:false},receivedAt);
        const pct = /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(f[32]) && Number.isFinite(Number(f[32])) ? Number(f[32]) : null;
        // Tencent's price/volume/turnover triplet reports exchange turnover in yuan.
        const amount = /^\d+$/.test(f[35]?.split('/')[2]||'') ? Number(f[35].split('/')[2]) : null;
        const turnoverAmountYuan=Number.isSafeInteger(amount)&&amount>0?amount:null;
        out.push({code,name:NAME[code],pct,turnoverAmountYuan,...observation,quoteMode:'index-observation',canNotify:false,
          tradeDate:quoteAt?new Date(quoteAt+28800000).toISOString().slice(0,10):null});
      }
    }
    return out.filter(row=>!rejected.has(row.code));
}
module.exports={timestamp,matchesIndexLabel,matchesTencentIndex,indexTarget,parseIndices,boundedQuoteBody,BodyLimitError};
