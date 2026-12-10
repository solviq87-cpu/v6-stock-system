'use strict';
// Source page identities only; HTML rendering remains in the browser.
  function links(code){
    if(typeof code!=='string'||!/^\d{6}$/.test(code))return [];
    const market=/^(60|68)/.test(code)?'sh':/^(00|30)/.test(code)?'sz':null;
    if(!market)return [];
    const symbol=market+code;
    return [
      {id:'eastmoney',name:'东方财富',url:'https://quote.eastmoney.com/'+symbol+'.html'},
      {id:'tonghuashun',name:'同花顺',url:'https://stockpage.10jqka.com.cn/'+code+'/'},
      {id:'sina',name:'新浪财经',url:'https://finance.sina.com.cn/realstock/company/'+symbol+'/5g.shtml'},
      {id:'xueqiu',name:'雪球',url:'https://xueqiu.com/S/'+symbol.toUpperCase()}
    ];
  }
module.exports={links};
