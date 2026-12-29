'use strict';
// Tencent field 6 and daily bars use shares for STAR, lots for the other A-share boards.
// A-share volume per lot is independent of a board's minimum order size.
function tencentVolumeUnit(code){return /^68[89]\d{3}$/.test(code)?'shares':'lots';}
module.exports={tencentVolumeUnit};
