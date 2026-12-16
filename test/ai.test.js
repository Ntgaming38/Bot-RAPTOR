const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ai = require('../src/utils/aiChat');

test('snapshot lists and counts public voice channels only', async () => {
  const channel = (id, permission) => ({
    id, type: 2, name: id, permissionsFor: () => permission,
  });
  const channels = [
    channel('public', { has: () => true }), channel('private', { has: () => false }),
    channel('unknown', null),
  ];
  const members = ['public', 'private', 'unknown', 'missing'].map(id => ({
    displayName: id + '-member', voice: { channelId: id },
  }));
  const guild = {
    name: 'Guild', roles: { everyone: {} }, members: { cache: members },
    channels: { cache: new Map(channels.map(ch => [ch.id, ch])) },
  };
  const snapshot = await ai.buildServerContext(guild, 'ai đang trong voice?');
  assert.match(snapshot, /voice công khai: 1 người/);
  assert.match(snapshot, /public-member/);
  assert.doesNotMatch(snapshot, /private|unknown|missing/);
});

function enableExternal(t){
  const previous=process.env.AI_ALLOW_EXTERNAL;
  process.env.AI_ALLOW_EXTERNAL='true';
  t.after(()=>{if(previous===undefined)delete process.env.AI_ALLOW_EXTERNAL;else process.env.AI_ALLOW_EXTERNAL=previous;});
}
test('Gemini queues by channel, enforces capacity and explains cooldown', async t => {
  enableExternal(t);
  t.mock.method(require('../src/utils/guildSettings'),'getGuildSettings',async()=>({aiChatCfg:{enabled:true,provider:'gemini'}}));
  const oldKey = process.env.AI_API_KEY;
  process.env.AI_API_KEY = 'test';
  t.after(() => {
    if (oldKey === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = oldKey;
  });
  const started = [], releases = [], replies = [];
  t.mock.method(global, 'fetch', async (_, options) => {
    started.push(JSON.parse(options.body).messages.at(-1).content);
    await new Promise(resolve => releases.push(resolve));
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) };
  });
  function ask(channelId, id) {
    return ai.maybeReply({
      channelId, content: id, client: { user: { id: '42' } }, author: { id },
      guild: { id: 'guild' }, channel: { sendTyping: async () => {} },
      reply: async ({ content }) => replies.push([id, content]),
    }, { aiChatCfg: { enabled: true, channelId, provider:'gemini' } });
  }
  const tasks = [ask('a', 'first'), ask('b', 'second'), ask('c', 'third')];
  tasks.push(ask('d', 'fourth'));
  for (let i = 0; i < 5; i++) tasks.push(ask('a', 'queued' + i));
  await ask('a', 'overflow');
  await ask('b', 'second');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(started.length, 3);
  assert.match(replies.find(([id]) => id === 'overflow')[1], /đã đầy/);
  assert.match(replies.find(([id]) => id === 'second')[1], /4 giây/);
  while (releases.length) {
    releases.shift()();
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.ok((await Promise.all(tasks)).every(Boolean));
  assert.deepEqual(started.map(x => x.split(': ').at(-1)),
    ['first', 'second', 'third', 'fourth', 'queued0', 'queued1', 'queued2', 'queued3', 'queued4']);
});

test('Muse and fallback share one send claim, even with a stale fallback item', async t => {
  enableExternal(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'raptor-ai-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const utils = path.join(dir, 'src', 'utils');
  fs.mkdirSync(utils, { recursive: true });
  for (const name of ['aiBridge', 'aiChat', 'aiLocal', 'aiResponse', 'jsonStore', 'messageStyle']) {
    fs.copyFileSync(require.resolve('../src/utils/' + name), path.join(utils, name + '.js'));
  }
  fs.writeFileSync(path.join(utils, 'guildSettings.js'), "exports.getGuildSettings = async () => ({aiChatCfg:{provider:'bridge',enabled:true}});");
  const bridge = require(path.join(utils, 'aiBridge'));
  const chat = require(path.join(utils, 'aiChat'));
  t.mock.method(chat, 'keyConfigured', () => true);
  let resume, started;
  const modelStarted = new Promise(resolve => { started = resolve; });
  t.mock.method(chat, 'callModel', () => {
    started();
    return new Promise(resolve => { resume = resolve; });
  });
  const posts = [];
  const channel = { send: async ({ content }) => posts.push(content) };
  const guild = { channels: { cache: new Map([['c', channel]]) } };
  const client = { guilds: { cache: new Map([['g', guild]]) } };
  let reply;
  bridge.registerRoutes({ get() {}, post(route, guard, handler) { reply = handler; } },
    { getClient: () => client });
  const item = await bridge.enqueue({ guildId: 'g', channelId: 'c', authorId: 'u', content: 'hi' });
  const fallback = bridge.processFallbacks(client, [item]);
  await modelStarted;
  const request = () => reply({ body: { id: item.itemId, text: 'Muse' } },
    { status() { return this; }, json() {} });
  await Promise.all([request(), request()]);
  resume('Gemini');
  await fallback;
  assert.deepEqual(posts, ['Muse']);
  assert.equal((await bridge.getItem(item.itemId)).state, 'answered');
});
