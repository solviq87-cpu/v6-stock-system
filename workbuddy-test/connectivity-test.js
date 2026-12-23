/**
 * WorkBuddy 代码生成链路测试文件
 * 用途：验证 AI 助手可否向仓库产生并提交代码
 * 注意：此文件为临时测试文件，验证完毕后会被删除
 */

/**
 * 简单的连通性自检函数
 * @param {number} a
 * @param {number} b
 * @returns {number} 两数之和
 */
function connectivitySelfTest(a, b) {
  if (typeof a !== 'number' || typeof b !== 'number') {
    throw new TypeError('connectivitySelfTest: 参数必须为数字');
  }
  return a + b;
}

/**
 * 修改测试：新增减法校验
 * @param {number} a
 * @param {number} b
 * @returns {number} a - b
 */
function connectivitySubtract(a, b) {
  return a - b;
}

module.exports = { connectivitySelfTest, connectivitySubtract };
