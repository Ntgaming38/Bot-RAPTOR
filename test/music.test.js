const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter, once } = require('node:events');
const { PassThrough } = require('node:stream');
const childProcess = require('node:child_process');
const { GuildNodeManager, GuildQueueEvent, Player, QueryType, Track } = require('discord-player');
const { registerVoiceGuard } = require('../src/music/voiceGuard');
const { youtubeStream, matchesSong } = require('../src/music/youtube');
const fallback = require('../src/music/fallback');
const diag = require('../src/music/diag');
const { playUrl } = require('../src/music/suggest');

const url = 'https://youtu.be/0909mbJpvGY';
const song = { title: 'Ngày hôm qua', duration: '04:00', url, source: 'youtube' };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'raptor-music-'));
diag.__setFileForTest(path.join(tmp, 'events.json'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// Dùng hàng chờ của discord-player thật, thay kết nối Discord bằng bộ phát giả.
async function connectedQueue(storage = { clear: async () => {} }, connect) {
  const guild = { id: 'guild' };
  const channel = { guild, id: 'voice', type: 2, isVoiceBased: () => true };
  const dispatcher = Object.assign(new EventEmitter(), {
    channel, voiceConnection: new EventEmitter(),
    disconnect() { this.disconnected = true; },
    end() {}, destroy() {},
  });
  const player = {
    client: {
      guilds: { resolve: g => g, resolveId: g => g.id || g },
      channels: { resolve: ch => ch },
    },
    voiceUtils: { connect: connect || (async () => dispatcher) },
    scanDeps: () => '', options: {}, events: new EventEmitter(),
    play: Player.prototype.play,
  };
  player.nodes = new GuildNodeManager(player);
  registerVoiceGuard({ player }, storage, { tryAutoplay: async () => false });
  const queue = player.nodes.create(guild, {
    onBeforeCreateStream: (track, type, q) => youtubeStream(track, q),
  });
  await queue.connect(channel);
  return queue;
}

function interceptIdle(t) {
  const schedule = global.setTimeout;
  let leave;
  t.mock.method(global, 'setTimeout', (fn, ms, ...args) => {
    const timer = schedule(fn, ms, ...args);
    if (ms === 60000) leave = () => { clearTimeout(timer); fn(); };
    return timer;
  });
  return () => leave();
}

test('v7 EmptyQueue waits 60 seconds and disconnects only the idle queue', async t => {
  const q = await connectedQueue();
  const expire = interceptIdle(t);
  assert.equal(q.options.leaveOnEnd, false);
  assert.equal(q.options.leaveOnEmpty, false);
  const dispatcher = q.dispatcher;
  dispatcher.emit('finish', { metadata: new Track(q.player, song) });
  await new Promise(resolve => setTimeout(resolve, 15));
  assert.ok(!dispatcher.disconnected);
  expire();
  assert.ok(dispatcher.disconnected);
  assert.match(diag.recentMusicEvents(1)[0].detail, /60 giây/);
});

test('the previous timer cannot disconnect a new song, even while buffering', async t => {
  const q = await connectedQueue();
  const expire = interceptIdle(t);
  q.dispatcher.emit('finish', null);
  q.addTrack(new Track(q.player, song));
  q.tracks.dispatch();
  expire();
  assert.equal(q.deleted, false);
});

test('empty yt-dlp output triggers one retry and the audio header is preserved', async t => {
  const q = await connectedQueue();
  const chunks = Buffer.alloc(25000, 5);
  chunks.write('RIFF');
  const oldEnv = process.env;
  process.env = { ...oldEnv, YOUTUBE_DL_DIR: path.dirname(process.execPath),
    YOUTUBE_DL_FILENAME: path.basename(process.execPath), YOUTUBE_COOKIE: '' };
  t.after(() => { process.env = oldEnv; });
  const attempts = [];
  t.mock.method(childProcess, 'spawn', (bin, args) => {
    attempts.push(args);
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(), stderr: new PassThrough(), exitCode: null, kill() {},
    });
    child.stdout.once('end', () => child.emit('close', child.exitCode));
    setImmediate(() => {
      if (attempts.length === 1) {
        child.stderr.end('ERROR: Requested format is not available');
        child.exitCode = 1;
        child.stdout.end();
      } else {
        child.exitCode = 0;
        child.stdout.end(chunks);
      }
    });
    return child;
  });
  const stream = await youtubeStream(new Track(q.player, song), q);
  const output = [];
  for await (const data of stream) output.push(data);
  assert.deepEqual(Buffer.concat(output), chunks);
  assert.equal(attempts.length, 2);
  assert.ok(attempts.every(args => args.includes('youtube:player_client=tv_embedded,web')));
  assert.ok(attempts[1].some(arg => arg.includes('ext=m4a')));
});

test('SoundCloud fallback checks title and duration and stays on the same track', async t => {
  const q = await connectedQueue();
  const track = new Track(q.player, song);
  const alternate = new Track(q.player, { title: 'Ngay hom qua (Official Audio)', duration: '4:05', source: 'soundcloud' });
  alternate.extractor = { stream: async () => 'matched-stream' };
  assert.equal(matchesSong(track, { title: song.title, durationMS: 60000 }), false);
  assert.equal(matchesSong(track, { title: 'Unrelated tune', durationMS: 240000 }), false);
  t.mock.method(fallback, 'createYtdlpStream', async () => { throw new Error('0 byte'); });
  q.player.search = async (query, options) => {
    assert.equal(options.searchEngine, QueryType.SOUNDCLOUD_SEARCH);
    return { tracks: [alternate] };
  };
  assert.equal(await youtubeStream(track, q), 'matched-stream');
  assert.equal(track.bridgedTrack, alternate);
  assert.equal(q.tracks.size, 0);
  assert.equal(diag.recentMusicEvents(1)[0].type, 'fallback');
});

test('v7 returning a failed track does not produce a successful /play result', async t => {
  const q = await connectedQueue();
  t.mock.method(fallback, 'createYtdlpStream', async () => { throw new Error('0 byte'); });
  q.player.search = async (target, options) => target instanceof Track
    ? Player.prototype.search.call(q.player, target, options)
    : { tracks: [] };
  const failed = once(q.player.events, GuildQueueEvent.PlayerError);
  await assert.rejects(playUrl(q.player, {
    voiceChannel: q.channel, guildId: q.guild.id, url, knownTrack: song,
  }), /YouTube.*SoundCloud/);
  const [, , track] = await failed;
  assert.ok(track.raw.playbackError);
  assert.ok(!q.dispatcher.disconnected);
  q.delete();
});

test('disconnect while loading cancels the retry and secondary search', async t => {
  const q = await connectedQueue();
  let calls = 0;
  t.mock.method(fallback, 'createYtdlpStream', async (input, { signal }) => {
    calls++;
    q.delete();
    signal.throwIfAborted();
  });
  await assert.rejects(youtubeStream(new Track(q.player, song), q), /hủy/);
  assert.equal(calls, 1);
});

// Các tình huống của 1.0.14. Không đăng nhập Discord hoặc ghi vào data/ của bot.
const suggest = require('../src/music/suggest');
const history = require('../src/music/history');
const playlist = require('../src/commands/music/playlist');
const disconnect = require('../src/commands/music/disconnect');
const persist = require('../src/utils/musicPersist');
const tracks = ['A', 'B', 'C'].map(title => ({ title, url: 'https://soundcloud.com/test/' + title }));

function picker(t) {
  let now = Date.now(), timer, customId;
  const played = [], edits = [], replies = [];
  const member = { voice: { channelId: 'v' } };
  const channel = { id: 'v' };
  const guild = {
    members: { cache: new Map([['u', member]]) },
    channels: { cache: new Map([['v', channel]]) },
  };
  const client = {
    guilds: { cache: new Map([['g', guild]]) },
    player: {
      search: async () => ({ tracks }),
      play: async (_, url) => { played.push(url); return { track: tracks.find(x => x.url === url) }; },
    },
  };
  const i = {
    member, user: { id: 'u', tag: 'listener' }, guildId: 'g',
    followUp: async data => {
      customId = data.components[0].toJSON().components[0].custom_id;
      assert.equal(suggest.pickStore.has(customId.split(':')[1]), false);
      now += 2500;
      return { edit: async data => edits.push(data) };
    },
    reply: async data => replies.push(data.content),
    deferUpdate: async () => {}, editReply: async data => edits.push(data),
  };
  const schedule = global.setTimeout;
  t.mock.method(Date, 'now', () => now);
  t.mock.method(global, 'setTimeout', (fn, ms, ...args) => {
    if (ms !== 60000) return schedule(fn, ms, ...args);
    timer = fn;
    return schedule(fn, ms, ...args);
  });
  t.after(() => {
    for (const entry of suggest.pickStore.values()) clearTimeout(entry.timer);
    suggest.pickStore.clear();
  });
  return {
    i, member, played, edits, replies,
    open: () => suggest.handleKeywordPlay(i, client, { channel, resolved: { query: 'song' } }),
    click: () => suggest.handlePickSelect({ ...i, customId, values: ['1'] }, client),
    advance: ms => { now += ms; },
    expire: async () => {
      const entry = suggest.pickStore.get(customId.split(':')[1]);
      clearTimeout(entry?.timer);
      timer();
      await new Promise(setImmediate);
    },
  };
}

test('#11 picker gives 60 seconds after a slow Discord response', async t => {
  const p = picker(t);
  await p.open();
  p.advance(59000);
  await p.click();
  await p.expire();
  assert.deepEqual(p.played, [tracks[1].url]);
  assert.deepEqual(p.replies, []);
  assert.equal(suggest.pickStore.size, 0);
});

test('#11 expired click cannot suppress the scheduled first song or create a second play', async t => {
  const p = picker(t);
  await p.open();
  p.advance(60001);
  await p.click();
  assert.match(p.replies[0], /hết hạn/);
  await p.expire();
  assert.deepEqual(p.played, [tracks[0].url]);
  assert.equal(suggest.pickStore.size, 0);
});

test('#11 failed menu delivery leaves no pending picker', async t => {
  const p = picker(t);
  p.i.followUp = async () => { throw Error('offline'); };
  await assert.rejects(p.open(), /offline/);
  assert.equal(suggest.pickStore.size, 0);
});

test('#12 automatic playback stops if requester leaves or moves', async t => {
  const p = picker(t);
  for (const id of [null, 'other']) {
    p.member.voice.channelId = 'v';
    await p.open();
    p.member.voice.channelId = id;
    p.advance(60000);
    await p.expire();
    assert.equal(suggest.pickStore.size, 0);
    assert.deepEqual(p.edits.at(-1).components, []);
    assert.match(p.edits.at(-1).content, /người yêu cầu đã rời phòng nên không tự phát/i);
  }
  assert.deepEqual(p.played, []);
});

test('#13 history replays by persisted ID, never by a stale index', async () => {
  const file = path.join(tmp, 'history.json');
  fs.writeFileSync(file, JSON.stringify({ g: { entries: [tracks[2]] } }));
  history.__setFileForTest(file);
  const a = await history.record('g', tracks[0]);
  const [button] = history.buttonSpecs(await history.list('g'));
  assert.ok(a.id);
  assert.equal(button.customId, 'historyplay:' + a.id);
  assert.equal(history.buttonSpecs([tracks[2]]).length, 0);
  const b = await history.record('g', tracks[1]);
  assert.notEqual(a.id, b.id);
  history.__clearCacheForTest();
  const played = [], errors = [];
  const client = { player: { play: async (_, url) => {
    played.push(url);
    return { track: tracks[0] };
  } } };
  const click = customId => history.handlePlayButton({
    guildId: 'g', customId, user: { id: 'u' }, member: { voice: { channel: {} } },
    reply: async d => errors.push(d.content), deferReply: async () => {}, editReply: async () => {},
  }, client);
  await click(button.customId);
  await click('historyplay:0');
  for (let i = 0; i < history.CAP; i++) await history.record('g', tracks[1]);
  await click(button.customId);
  assert.deepEqual(played, [tracks[0].url]);
  assert.deepEqual(errors, Array(2).fill('Bài này không còn trong lịch sử nữa.'));
});

async function runPlaylist(t, { failFirst = false, active = false, items = [song, tracks[1], tracks[2]] } = {}) {
  t.mock.method(require('../src/utils/playlists'), 'get', async () => ({ name: 'mix', tracks: items }));
  let reply;
  const ordered = [];
  const queue = { isPlaying: () => true, addTrack: item => ordered.push(item.url) };
  const player = {
    nodes: { get: () => queue },
    play: async (_, input) => {
      const track = typeof input === 'string' ? { url: input } : input;
      if (track.url === song.url) {
        assert.ok(track instanceof Track);
        if (failFirst) track.raw.playbackError = 'Lỗi nguồn YouTube';
      }
      if (!track.raw?.playbackError) {
        ordered.push(track.url);
        if (!active) queue.currentTrack = track;
      }
      return { track, queue };
    },
    search: async url => ({ tracks: [{ url }] }),
  };
  await playlist.execute({
    guildId: 'g', guild: { members: {} }, user: { id: 'u' }, client: { player },
    member: { voice: { channel: { permissionsFor: () => ({ has: () => true }) } } },
    options: { getSubcommand: () => 'play', getString: () => 'mix' },
    deferReply: async () => {}, editReply: async data => { reply = data.embeds[0].toJSON(); },
  });
  return { ordered, reply };
}

test('#14 playlist reports an initial YouTube error, counts skips and continues in order', async t => {
  const { ordered, reply } = await runPlaylist(t, { failFirst: true });
  assert.match(reply.title, /Lỗi/);
  assert.match(reply.description, /Lỗi nguồn YouTube/);
  assert.match(reply.description, /Bỏ qua \*\*1\*\*/);
  assert.doesNotMatch(reply.description, /đang phát/i);
  assert.deepEqual(ordered, [tracks[1].url, tracks[2].url]);
});

test('#14 single broken YouTube track never produces a success response', async t => {
  const { ordered, reply } = await runPlaylist(t, { items: [song], failFirst: true });
  assert.deepEqual(ordered, []);
  assert.match(reply.title, /Lỗi/);
  assert.match(reply.description, /Bỏ qua \*\*1\*\*/);
  assert.doesNotMatch(reply.description, /đang phát/i);
});

test('#14 normal playlist starts and queues all remaining songs', async t => {
  const { ordered, reply } = await runPlaylist(t);
  assert.deepEqual(ordered, [song.url, tracks[1].url, tracks[2].url]);
  assert.match(reply.description, /Đang phát playlist/);
  assert.match(reply.description, /Bỏ qua \*\*0\*\*/);
});

test('#14 appending to a busy queue does not announce a start', async t => {
  const { reply } = await runPlaylist(t, { active: true });
  assert.doesNotMatch(reply.description, /đang phát/i);
  assert.match(reply.description, /hàng chờ/);
});

function disconnectInteraction(voice) {
  let result;
  const respond = async payload => { result = payload.embeds[0].toJSON(); };
  const interaction = {
    guildId: 'guild', guild: { members: { me: { id: 'bot', voice } } },
    member: { voice: { channel: { id: 'voice' } } },
    reply: respond, deferReply: async () => {}, editReply: respond,
  };
  return async player => {
    await disconnect.execute(interaction, { player, user: { id: 'bot' } });
    return result;
  };
}

test('#15 restart preserves snapshots except for the guild that used /disconnect', async t => {
  // Chạy module lưu trữ trong thư mục độc lập để mô phỏng khởi động lại với JSON.
  const utils = path.join(tmp, 'restart', 'src', 'utils');
  fs.mkdirSync(utils, { recursive: true });
  for (const name of ['musicPersist.js', 'jsonStore.js']) {
    fs.copyFileSync(path.join(__dirname, '../src/utils', name), path.join(utils, name));
  }
  const modulePath = path.join(utils, 'musicPersist.js');
  const store = require(modulePath);
  const restart = async () => {
    delete require.cache[modulePath];
    return (await require(modulePath).all()).map(row => row.guildId).sort();
  };
  t.mock.method(persist, 'clear', store.clear);
  const snapshot = { voiceChannelId: 'voice', current: song };
  await store.save('other', snapshot);
  // Tiến trình con kết thúc đột ngột ngay sau khi ghi, không có bước dọn hàng chờ.
  const crash = childProcess.spawnSync(process.execPath, ['-e', `
    require(process.argv[1]).save('guild', JSON.parse(process.argv[2]))
      .then(() => process.exit(17));
  `, modulePath, JSON.stringify(snapshot)]);
  assert.equal(crash.status, 17);
  const interrupted = await connectedQueue(store);
  interrupted.delete(); // QueueDelete bình thường, không phải /disconnect.
  assert.deepEqual(await restart(), ['guild', 'other']);
  const q = await connectedQueue(store);
  const dispatcher = q.dispatcher;
  const run = disconnectInteraction({ get channel() { return dispatcher.disconnected ? null : q.channel; } });
  assert.match((await run(q.player)).title, /Thành công/);
  assert.equal(q.deleted, true);
  assert.deepEqual(await restart(), ['other']);
});

test('#15 a delayed Mongo write cannot undo /disconnect', async t => {
  const db = require('../src/db');
  t.mock.method(db, 'isMongo', () => true);
  const actions = [];
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  t.mock.method(db.MusicQueue, 'updateOne', async () => {
    await pending;
    actions.push('save');
  });
  t.mock.method(db.MusicQueue, 'deleteOne', async ({ guildId }) => actions.push('clear:' + guildId));
  const saving = persist.save('guild', { current: song });
  const clearing = persist.clear('guild');
  await new Promise(setImmediate);
  assert.deepEqual(actions, []);
  finish();
  await Promise.all([saving, clearing]);
  assert.deepEqual(actions, ['save', 'clear:guild']);
});

test('#16 disconnect without a queue destroys the bot connection and verifies departure', async t => {
  const cleared = [];
  t.mock.method(persist, 'clear', async id => { cleared.push(id); return true; });
  const voice = { channel: { id: 'voice' } };
  const run = disconnectInteraction(voice);
  const player = {
    nodes: { get: () => null },
    voiceUtils: { getConnection: (guild, group) => {
      assert.equal(guild, 'guild');
      assert.equal(group, 'bot');
      return { destroy: () => setImmediate(() => { voice.channel = null; }) };
    } },
  };
  const result = await run(player);
  assert.equal(voice.channel, null);
  assert.match(result.description, /Đã rời/);
  assert.deepEqual(cleared, ['guild']);
  assert.match((await run(player)).description, /Bot không ở trong voice/);
  assert.deepEqual(cleared, ['guild']);
});

test('#16 missing connection falls back to Discord and reports API failure', async t => {
  t.mock.method(persist, 'clear', async () => true);
  const voice = { channel: { id: 'voice' }, disconnect: async () => { throw Error('Discord unavailable'); } };
  const run = disconnectInteraction(voice);
  const player = { nodes: { get: () => null } };
  assert.match((await run(player)).description, /Discord unavailable/);
  voice.disconnect = async () => { voice.channel = null; };
  assert.match((await run(player)).title, /Thành công/);
});

test('#16 a connection destroy request alone is not proof the bot left', async t => {
  t.mock.method(persist, 'clear', async () => true);
  const voice = { channel: { id: 'voice' }, fetch: async () => voice };
  const run = disconnectInteraction(voice);
  const result = await run({ voiceUtils: { getConnection: () => ({ destroy() {} }) } });
  assert.match(result.title, /Lỗi/);
  assert.doesNotMatch(result.description, /👋 Đã rời/);
});

test('discord-player 7.2 applies room limits and reorders tracks using the real queue', async t => {
  t.mock.method(require('../src/utils/guildSettings'), 'lastKnown', () => ({ musicMemberLimit: 2 }));
  const q = await connectedQueue();
  const make = id => new Track(q.player, { ...song, url: 'https://youtu.be/' + id, requestedBy: { id: '123' } });
  const a = make('one'), b = make('two');
  q.addTrack(a);
  assert.throws(() => q.addTrack(make('one')), /đang phát/);
  q.addTrack(b);
  assert.throws(() => q.addTrack(make('three')), /tối đa/);
  const { move, revision } = require('../src/dashboard/music');
  const version = revision(q);
  assert.equal(move(q, { from: 0, to: 1, version }), true);
  assert.deepEqual(q.tracks.toArray().map(x => x.id), [b.id, a.id]);
  assert.equal(move(q, { from: 0, to: 1, version }), false);
  q.delete();
});


test('v7 keeps encoding Opus across EQ changes without reopening or skipping the source', {timeout: 10000}, async t => {
  const { StreamDispatcher } = require('discord-player');
  const eq = require('../src/music/equalizer');
  const connection = Object.assign(new EventEmitter(), { state: { status: 'ready' }, subscribe() {} });
  const audioPlayer = Object.assign(new EventEmitter(), { state: { status: 'playing' }, play() {} });
  const q = await connectedQueue(undefined, (channel, { queue }) =>
    new StreamDispatcher(connection, channel, queue, 1000, audioPlayer));
  const events = [];
  for (const name of [GuildQueueEvent.PlayerSkip, GuildQueueEvent.PlayerError, GuildQueueEvent.PlayerFinish]) {
    q.player.events.on(name, () => events.push(name));
  }
  const sources = [];
  q.onBeforeCreateStream = async () => {
    const src = new PassThrough();
    sources.push(src);
    return src;
  };
  q.onAfterCreateStream = eq.afterCreateStream;
  // Đưa PCM đã giải mã qua DSP, bộ đổi tốc độ và bộ mã hóa Opus thật của v7.
  t.mock.method(q.filters.ffmpeg, 'createStream', src => src);
  t.after(() => { for (const src of sources) src.destroy(); });
  const tone = Buffer.alloc(3840 * 5);
  for (let i = 0; i < tone.length / 2; i++) tone.writeInt16LE(Math.round(10000 * Math.sin(i * 0.1)), i * 2);

  const first = new Track(q.player, song);
  const second = new Track(q.player, { ...song, title: 'Bài tiếp theo' });
  await q.node.play(first);
  const resource = q.dispatcher.audioResource;
  const output = resource.playStream;
  output.resume();
  q.addTrack(second);
  for (const [effect, rate] of [['bassboost',48000],['nightcore',60000],['vaporwave',38400],
    ['karaoke',48000],['off',48000],['nightcore',60000]]) {
    assert.ok(eq.apply(q, effect).message, effect);
    assert.equal(q.filters.resampler.sampleRate, rate);
    assert.equal(q.filters.equalizer.getEQ()[0].gain, effect === 'bassboost' ? 0.25 : 0);
    assert.equal(q.dispatcher.audioResource, resource);
    assert.equal(q.currentTrack, first);
    assert.equal(q.tracks.size, 1);
    assert.equal(sources.length, 1);
    const packet = once(output, 'data');
    sources[0].write(Buffer.from(tone));
    const [frame] = await packet;
    assert.ok(frame.length > 3, 'phải có âm thanh sau khi đổi ' + effect);
    assert.deepEqual(events, []);
  }
  const end = once(output, 'end');
  sources[0].end();
  await end;
  await new Promise(resolve => setImmediate(resolve));
  await q.node.play(q.tracks.dispatch(), { queue: false });
  assert.equal(q.currentTrack, second);
  assert.equal(sources.length, 2);
  assert.equal(q.filters.resampler.sampleRate, 60000);
  assert.equal(eq.current(q), 'nightcore');
  assert.ok(eq.apply(q, 'off').message);
  assert.equal(q.filters.resampler.sampleRate, 48000);
  const next = q.dispatcher.audioResource.playStream;
  const packet = once(next, 'data'), ended = once(next, 'end');
  sources[1].end(tone);
  assert.ok((await packet)[0].length > 3);
  await ended;
  assert.deepEqual(events, []);
});

test('Karaoke handles split stereo frames and leaves mono audible, off preserves PCM', async () => {
  const eq = require('../src/music/equalizer');
  const q = {
    currentTrack: {}, node: { isPaused: () => false }, isPlaying: () => true,
    filters: { equalizer: { setEQ() {} }, resampler: { sampleRate: 48000 } },
  };
  const input = new PassThrough();
  const { stream } = await eq.afterCreateStream(input, q, q.currentTrack);
  const chunks = [];
  stream.on('data', buf => chunks.push(buf));
  const stereo = Buffer.alloc(12);
  [12000,12000,8000,-8000,32767,-32768].forEach((n,i) => stereo.writeInt16LE(n,2*i));
  assert.ok(eq.apply(q,'karaoke').message);
  const copy = Buffer.from(stereo);
  input.write(copy.subarray(0,3));
  input.write(copy.subarray(3,6));
  input.write(copy.subarray(6));
  assert.ok(eq.apply(q,'off').message);
  const end = once(stream,'end');
  input.end(stereo);
  await end;
  const result = Buffer.concat(chunks);
  assert.equal(result.readInt16LE(0),3000);
  assert.equal(result.readInt16LE(2),3000);
  assert.deepEqual(result.subarray(4,12),stereo.subarray(4));
  assert.deepEqual(result.subarray(12),stereo);
});
