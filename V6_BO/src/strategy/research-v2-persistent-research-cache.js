'use strict';
const {createPersistentResearchCache}=require('./persistent-research-cache');
const {adaptCachedKline}=require('./research-v2-cached-kline-adapter');
module.exports=createPersistentResearchCache(adaptCachedKline);
