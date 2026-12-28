'use strict';
// Isolated dependency for the original sender fixtures. No route or credentials.
module.exports=()=>({schemaVersion:1,principalId:'fixture-owner',systemId:'fixture-system',
  configRevision:1,identityRevision:1,channelRevision:1,channelDigest:'a'.repeat(64),validFrom:1});
