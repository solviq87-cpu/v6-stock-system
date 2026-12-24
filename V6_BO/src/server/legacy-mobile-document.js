'use strict';
const fs=require('node:fs'),path=require('node:path');
const wash=fs.readFileSync(path.join(__dirname,'legacy-mobile-wash.js'),'utf8').trimEnd();
module.exports=function legacyMobileDocument(bytes){
 const html=bytes.toString('utf8');
 const begin=html.indexOf('function renderWashTrend(d){');
 const end=html.indexOf('// Mobile and desktop are two read-only clients',begin);
 if(begin<0||end<=begin||!wash.startsWith('function renderWashTrend(d){')||
    !wash.includes('/api/wash-trend/published?board='))throw Error('Legacy mobile wash block unavailable');
 return Buffer.from(html.slice(0,begin)+wash+'\n\n'+html.slice(end));
};
