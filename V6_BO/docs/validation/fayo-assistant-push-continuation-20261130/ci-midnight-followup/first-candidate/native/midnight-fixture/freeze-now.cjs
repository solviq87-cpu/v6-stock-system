'use strict';
const now=Date.parse(process.env.FAYO_AUDIT_NOW);
if(!Number.isSafeInteger(now))throw Error('audit clock required');
Date.now=()=>now;
