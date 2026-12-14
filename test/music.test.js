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
async function connectedQueue() {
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
    voiceUtils: { connect: async () => dispatcher },
    scanDeps: () => '', options: {}, events: new EventEmitter(),
    play: Player.prototype.play,
  };
  player.nodes = new GuildNodeManager(player);
  registerVoiceGuard({ player }, { clear: async () => {} }, { tryAutoplay: async () => false });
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
