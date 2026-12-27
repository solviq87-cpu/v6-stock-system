require('node:net').Socket.prototype.connect=function(){throw Error('no network in the isolated test')};
