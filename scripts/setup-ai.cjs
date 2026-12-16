'use strict';
// Chạy bằng cùng tài khoản với dịch vụ RAPTOR.
require('dotenv').config({quiet:true});
const local = require('../src/utils/aiLocal');
const {createRuntime, enabled} = require('../src/utils/aiRuntime');
async function setup() {
  if (!local.canInstall()) throw Error('Cần Linux x64, AI_LOCAL_AUTO khác false và AI_LOCAL_MODEL là qwen3:1.7b hoặc qwen3:0.6b.');
  if (enabled()) return console.log('Qwen đã được cài. Kiểm tra /ai status sau khi khởi động lại RAPTOR.');
  if ((await local.status()).ready) return console.log('Mô hình Ollama đã có trên VPS.');
  const runtime = createRuntime({report:state => console.log('[ai-local]',state)});
  try {
    if (!(await runtime.start()).ready) throw Error('Chưa cài được Qwen. Kiểm tra dung lượng, RAM, curl và tar.');
    console.log('Qwen3 0.6B đã trả lời thử thành công.');
  } finally { runtime.stop(); }
}
setup().catch(e => { console.error(e.message); process.exitCode = 1; });
