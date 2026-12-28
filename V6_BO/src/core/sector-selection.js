'use strict';
// Directory and replay use different provider identifiers. Keep their
// cardinalities and grammars distinct across HTTP, storage and replay.
const key = b => b.category + '|' + b.code;
function selection(value) {
  if (!Array.isArray(value) || value.length > 6 || value.some(b => !b || !['industry', 'concept'].includes(b.category) || typeof b.code !== 'string' || !/^BK\d{4}$/.test(b.code)) || new Set(value.map(key)).size !== value.length)
    throw Error('板块选择必须为至多6个明确且不重复的行业/概念身份');
  return value.map(b => ({ category: b.category, code: b.code })).sort((a, b) => key(a).localeCompare(key(b)));
}
function validateSelection(sectorIds) {
  if (sectorIds === undefined) return null;
  if (!Array.isArray(sectorIds) || !sectorIds.length || sectorIds.length > 30 ||
    new Set(sectorIds).size !== sectorIds.length || sectorIds.some(s => typeof s !== 'string' ||
      !/^(?:industry|concept)\|[A-Za-z0-9_-]{2,30}$/.test(s)))
    throw Error('sectorIds须为1至30个不重复的category|code明确身份');
  return [...sectorIds].sort();
}

module.exports={sectorKey:key,boardSelection:selection,validateSelection};
