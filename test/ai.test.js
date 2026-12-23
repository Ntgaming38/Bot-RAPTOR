const test = require('node:test');
const assert = require('node:assert/strict');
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

test('VPS queues requests, enforces capacity and explains cooldown', async t => {
  const vps=require('../src/utils/aiVps');
  t.mock.method(vps,'configured',()=>true);
  t.mock.method(require('../src/utils/guildSettings'),'getGuildSettings',async()=>({aiChatCfg:{enabled:true,provider:'vps'}}));
  const started = [], releases = [], replies = [];
  t.mock.method(vps, 'chat', async (_, turns) => {
    started.push(turns.at(-1).content);
    await new Promise(resolve => releases.push(resolve));
    return 'ok';
  });
  function ask(channelId, id) {
    return ai.maybeReply({
      channelId, content: id, client: { user: { id: '42' } }, author: { id },
      guild: { id: 'guild' }, channel: { sendTyping: async () => {} },
      reply: async ({ content }) => replies.push([id, content]),
    }, { aiChatCfg: { enabled: true, channelId, provider:'vps' } });
  }
  const tasks = [ask('a', 'first'), ask('b', 'second'), ask('c', 'third')];
  tasks.push(ask('d', 'fourth'));
  for (let i = 0; i < 2; i++) tasks.push(ask('a', 'queued' + i));
  await ask('a', 'overflow');
  await ask('b', 'second');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(started.length, 1);
  assert.match(replies.find(([id]) => id === 'overflow')[1], /đã đầy/);
  assert.match(replies.find(([id]) => id === 'second')[1], /4 giây/);
  while (releases.length) {
    releases.shift()();
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.ok((await Promise.all(tasks)).every(Boolean));
  assert.deepEqual(started.map(x => x.split(': ').at(-1)),
    ['first', 'second', 'third', 'fourth', 'queued0', 'queued1']);
});
