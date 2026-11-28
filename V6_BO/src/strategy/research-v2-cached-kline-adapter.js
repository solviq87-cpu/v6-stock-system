'use strict';
// Preserve the V2 entry point and detailed per-day risk fields.
const {adaptResearchV2CachedKline:adaptCachedKline}=require('./cached-kline-adapter');
module.exports={adaptCachedKline};
