'use strict';

const {readAssistantPreferences,validateAssistantPreferences} = require('../core/investment-assistant-preferences');
const own = (value,key) => Object.hasOwn(value || {},key);
function invalid(message) { throw Object.assign(Error(message),{code:'CONFIG_INVALID',statusCode:400}); }
function record(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype,null].includes(Object.getPrototypeOf(value))) invalid('通知设置格式错误');
}

// The original settings revision and private config file remain authoritative.
// The shared limits are projected in both directions for old and new clients.
function readAssistantSettings(config={},legacy={}) {
  record(config);record(legacy);
  const current = readAssistantPreferences(config.investmentAssistant);
  if (config.investmentAssistant !== undefined) return current;
  const patch = {};
  if (legacy.pushDailyMsgs !== undefined) patch.maxOrdinaryPerDay = legacy.pushDailyMsgs;
  if (legacy.pushCooldownMin !== undefined) patch.cooldownMinutes = legacy.pushCooldownMin;
  if (legacy.quietStart !== undefined && legacy.quietEnd !== undefined)
    patch.quietHours = {enabled:legacy.quietStart !== legacy.quietEnd,start:legacy.quietStart,end:legacy.quietEnd};
  return validateAssistantPreferences(patch,{current});
}
function assistantSettingsPatch(config,input,patch,legacy={}) {
  record(config);record(input);record(patch);record(legacy);
  const current = readAssistantSettings(config,legacy);
  if (own(input,'investmentAssistant')) {
    const next = validateAssistantPreferences(input.investmentAssistant,{current});
    if (next.quietHours.enabled && next.quietHours.start === next.quietHours.end)
      invalid('免打扰开始与结束相同表示关闭，请修改时间或关闭免打扰');
    const shared = {pushDailyMsgs:next.maxOrdinaryPerDay,pushCooldownMin:next.cooldownMinutes,
      quietStart:next.quietHours.start,quietEnd:next.quietHours.enabled?next.quietHours.end:next.quietHours.start};
    for (const [key,value] of Object.entries(shared)) {
      if (own(patch,key) && patch[key] !== value) invalid('助理设置与原通知设置冲突，请统一后保存');
    }
    return {...patch,...shared,investmentAssistant:next};
  }
  const delta = {};
  if (own(patch,'pushDailyMsgs')) delta.maxOrdinaryPerDay = patch.pushDailyMsgs;
  if (own(patch,'pushCooldownMin')) delta.cooldownMinutes = patch.pushCooldownMin;
  if (own(patch,'quietStart') || own(patch,'quietEnd')) {
    const start = own(patch,'quietStart') ? patch.quietStart : legacy.quietStart ?? current.quietHours.start;
    const end = own(patch,'quietEnd') ? patch.quietEnd : legacy.quietEnd ?? (current.quietHours.enabled?current.quietHours.end:current.quietHours.start);
    delta.quietHours = {enabled:start !== end,start,end};
  }
  if (!Object.keys(delta).length) return patch;
  const next = validateAssistantPreferences(delta,{current});
  // Validate shared fields even before the assistant is enabled, without
  // introducing a new preference record for an otherwise legacy-only edit.
  return config.investmentAssistant === undefined ? patch : {...patch,investmentAssistant:next};
}

module.exports = {readAssistantSettings,assistantSettingsPatch};
