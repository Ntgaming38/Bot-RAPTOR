'use strict';

// Chỉ chủ VPS cấu hình kết nối. Không dùng khóa, nguồn hoặc mô hình từ bản cũ.
function connection() {
  if (process.env.AI_VPS_ENABLED !== 'true') return null;
  const key = process.env.AI_VPS_KEY?.trim();
  const model = process.env.AI_VPS_MODEL?.trim();
  if (!key || !model) return null;
  let base;
  try { base = new URL(process.env.AI_VPS_URL); } catch { return null; }
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) return null;
  base.pathname = base.pathname.replace(/\/+$/, '') + '/chat/completions';
  return { endpoint: base.href, key, model };
}

function configured() {
  return !!connection();
}

function health() {
  return { status: configured() ? 'configured' : 'off', local: false };
}

async function chat(cfg, turns, context) {
  const vps = connection();
  if (!vps || cfg.provider !== 'vps' || !cfg.enabled) throw Error('AI Chat đang tắt.');
  const system = [cfg.persona, context].filter(Boolean).join('\n\n');
  const res = await fetch(vps.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + vps.key },
    body: JSON.stringify({
      model: vps.model, messages: [{role:'system', content:system}, ...turns],
      max_tokens: 768, temperature: 0.6, stream: false,
    }),
  });
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw Object.assign(Error('VPS AI lỗi HTTP'), {status: res.status});
  }
  const content = (await res.json())?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) throw Error('VPS AI chưa trả lời.');
  return content.trim();
}

module.exports = {configured, health, chat};
