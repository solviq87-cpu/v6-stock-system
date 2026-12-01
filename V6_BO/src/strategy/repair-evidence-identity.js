'use strict';
// An upstream symbol-bound response may omit repeated row identity. But no
// explicit contradictory identity may be hidden by a caller's outer code.
function matchesDeclaredSecurity(value, expected) {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    ['code','symbol'].every(key => value[key] == null ||
      typeof expected === 'string' && value[key] === expected);
}
module.exports={matchesDeclaredSecurity};
