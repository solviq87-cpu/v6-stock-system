'use strict';
const fs=require('fs'), path=require('path');
function loadPack(file=path.join(__dirname,'../../strategies/a-share-strategy-pack.json')){
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
module.exports={loadPack};
