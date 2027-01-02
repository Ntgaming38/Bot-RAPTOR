// Trình phát TTS: một AudioPlayer riêng (discord-voip) trên cùng một
// VoiceConnection của server. Khi nhạc đang phát, TTS tạm dừng nhạc và
// mượn subscription của connection để nói, xong trả lại cho nhạc.
// (discord-player chỉ subscribe player của nó một lần lúc tạo dispatcher,
// nên việc mượn/trả subscription là an toàn.)
const { Readable } = require('node:stream');
const {
  joinVoiceChannel, createAudioPlayer, createAudioResource, entersState,
  AudioPlayerStatus, VoiceConnectionStatus, StreamType, getVoiceConnection,
} = require('discord-voip');
const { synthesize } = require('./engine');
const { TtsQueue } = require('./queue');

const RESUME_DELAY_MS = 2000; // hàng chờ rỗng 2 giây mới trả nhạc lại

class TtsPlayer {
  constructor(client, guild) {
    this.client = client;
    this.guild = guild;
    this.guildId = guild.id;
    this.queue = new TtsQueue();
    this.audioPlayer = createAudioPlayer();
    this.connection = null;
    this.ownsConnection = false; // true nếu TTS tự join; false nếu mượn của nhạc
    this.voiceChannelId = null;
    this.textChannelId = null;
    this.rate = 1.0;
    this.speaking = false;
    this.musicPausedByTts = false;
    this.resumeTimer = null;
    this.currentItem = null;
    this.onIdle = null; // callback khi hàng chờ rỗng (service dùng để dọn)
    this._stopped = false;

    this.audioPlayer.on('error', (e) => {
      console.warn('[tts] lỗi AudioPlayer:', e?.message || e);
      this._onUtteranceDone();
    });
    this.audioPlayer.on('stateChange', (oldState, newState) => {
      if (oldState.status !== AudioPlayerStatus.Idle && newState.status === AudioPlayerStatus.Idle) {
        this._onUtteranceDone();
      }
    });
  }

  get connected() {
    return !!this.connection && this.connection.state.status !== VoiceConnectionStatus.Destroyed;
  }

  get channelId() { return this.voiceChannelId; }

  musicQueue() {
    try { return this.client?.player?.nodes?.get(this.guildId) || null; } catch { return null; }
  }

  // Lấy connection nhạc nếu bot đang phát nhạc ở đúng kênh này.
  musicConnection() {
    const q = this.musicQueue();
    if (!q) return null;
    try {
      const conn = q.connection;
      if (conn && conn.state.status !== VoiceConnectionStatus.Destroyed) return conn;
    } catch {}
    return null;
  }

  // Vào kênh thoại (hoặc gắn vào kênh bot đang ở nếu nhạc đang phát ở đó).
  // Từ chối nếu bot đang ở một kênh thoại khác trong server này.
  async join(voiceChannel, textChannelId) {
    if (this.connected && this.voiceChannelId === voiceChannel.id) {
      this.textChannelId = textChannelId || this.textChannelId;
      return { moved: false };
    }
    // Bot đang ở kênh khác (nhạc đang phát ở đó) -> không chen vào.
    const existing = getVoiceConnection(this.guildId);
    if (existing && existing.state.status !== VoiceConnectionStatus.Destroyed) {
      const chId = existing.joinConfig?.channelId;
      if (chId && chId !== voiceChannel.id) {
        throw new Error('Bot đang ở một kênh thoại khác trong server này. Hãy dùng /leave trước hoặc vào cùng kênh đó.');
      }
    }
    const musicConn = this.musicConnection();
    if (musicConn && musicConn.joinConfig?.channelId === voiceChannel.id) {
      this.connection = musicConn;
      this.ownsConnection = false;
    } else {
      this.connection = joinVoiceChannel({
        channelId: voiceChannel.id,
        guildId: this.guildId,
        adapterCreator: this.guild.voiceAdapterCreator,
        selfDeaf: false,
        selfMute: false,
      });
      this.ownsConnection = true;
      try {
        await entersState(this.connection, VoiceConnectionStatus.Ready, 10_000);
      } catch {
        try { this.connection.destroy(); } catch {}
        this.connection = null;
        this.ownsConnection = false;
        throw new Error('Không vào được kênh thoại (quá hạn 10 giây).');
      }
    }
    this.voiceChannelId = voiceChannel.id;
    this.textChannelId = textChannelId || this.textChannelId;
    return { moved: true };
  }

  // Tạm dừng nhạc (nếu đang phát ở cùng kênh) để TTS nói.
  async pauseMusic() {
    const q = this.musicQueue();
    if (!q || this.musicPausedByTts) return;
    try {
      const playing = q.isPlaying?.() ?? (q.dispatcher && !q.dispatcher.isPaused?.());
      if (!playing) return;
      if (q.node?.setPaused) await q.node.setPaused(true);
      else if (q.setPaused) await q.setPaused(true);
      this.musicPausedByTts = true;
    } catch (e) {
      console.warn('[tts] không tạm dừng được nhạc:', e?.message);
    }
  }

  // Trả subscription + tiếp tục nhạc sau khi TTS đọc xong.
  async resumeMusic() {
    if (!this.musicPausedByTts) return;
    this.musicPausedByTts = false;
    const q = this.musicQueue();
    if (!q) return;
    try {
      const dispatcher = q.dispatcher;
      if (dispatcher?.audioPlayer && this.connection) {
        this.connection.subscribe(dispatcher.audioPlayer);
      }
      if (q.node?.setPaused) await q.node.setPaused(false);
      else if (q.setPaused) await q.setPaused(false);
    } catch (e) {
      console.warn('[tts] không tiếp tục được nhạc:', e?.message);
    }
  }

  // Đánh thức vòng đọc đang chờ 2 giây (có câu mới vào hàng chờ, hoặc đang rời phòng).
  _wakeLoop() {
    if (this.resumeTimer) { clearTimeout(this.resumeTimer); this.resumeTimer = null; }
    if (this._resumeResolve) { const r = this._resumeResolve; this._resumeResolve = null; r(); }
  }

  enqueue(item) {
    this.queue.enqueue(item);
    this._wakeLoop();
    if (!this.speaking) this._loop();
    return this.queue.size;
  }

  // Vòng đọc: lấy câu tiếp theo, tổng hợp rồi phát; hết câu thì chờ 2s rồi trả nhạc.
  async _loop() {
    if (this.speaking || this._stopped) return;
    this.speaking = true;
    try {
      while (!this._stopped) {
        const item = this.queue.next();
        if (!item) {
          this.currentItem = null;
          // Hết câu: chờ 2 giây, nếu không có câu mới thì trả nhạc lại.
          await new Promise((resolve) => { this._resumeResolve = resolve; this.resumeTimer = setTimeout(resolve, RESUME_DELAY_MS); });
          this.resumeTimer = null;
          this._resumeResolve = null;
          if (this.queue.size === 0) {
            await this.resumeMusic();
            this.speaking = false;
            if (this.onIdle) this.onIdle();
            return;
          }
          continue;
        }
        this.currentItem = item;
        this.queue.current = item;
        await this._speakItem(item);
        this.currentItem = null;
        this.queue.current = null;
      }
    } finally {
      this.speaking = false;
    }
  }

  // Tổng hợp một câu thành MP3 rồi phát qua connection.
  async _speakItem(item) {
    if (!this.connected) return;
    try {
      await this.pauseMusic();
    } catch {}
    let mp3;
    try {
      const rate = this.queue.effectiveRate(this.rate);
      mp3 = await synthesize(item.text, { voice: item.voice, rate });
    } catch (e) {
      console.warn('[tts] tổng hợp lỗi, bỏ câu:', e?.message);
      return;
    }
    if (this._stopped || !this.connected) return;
    // Mượn subscription ngay trước khi phát (phòng khi nhạc vừa tạo dispatcher mới).
    try { this.connection.subscribe(this.audioPlayer); } catch {}
    const resource = createAudioResource(Readable.from(mp3), { inputType: StreamType.Arbitrary });
    const done = new Promise((resolve) => { this._utteranceResolve = resolve; });
    this.audioPlayer.play(resource);
    await done;
  }

  // Gọi khi một câu phát xong (Idle) hoặc lỗi -> giải phóng _speakItem.
  _onUtteranceDone() {
    if (this._utteranceResolve) {
      const r = this._utteranceResolve;
      this._utteranceResolve = null;
      r();
    }
  }

  // Bỏ câu đang đọc (trả về true nếu có câu đang đọc).
  skipCurrent() {
    if (!this.currentItem) return false;
    try { this.audioPlayer.stop(true); } catch {}
    this._onUtteranceDone();
    return true;
  }

  clearQueue() {
    return this.queue.clear();
  }

  get pendingCount() { return this.queue.size; }
  get isSpeaking() { return !!this.currentItem; }

  // Rời kênh thoại: dừng phát, trả nhạc (nếu mượn connection của nhạc thì
  // trả subscription, không phá connection), phá connection nếu TTS tự tạo.
  async leave() {
    this._stopped = true;
    this._wakeLoop();
    this.queue.clear();
    this.queue.current = null;
    this.currentItem = null;
    try { this.audioPlayer.stop(true); } catch {}
    this._onUtteranceDone();
    // Trả nhạc về trạng thái trước khi TTS chen vào.
    if (this.musicPausedByTts) await this.resumeMusic();
    if (this.connection && !this.ownsConnection) {
      // Mượn connection của nhạc: trả subscription cho nhạc, không phá connection.
      try {
        const q = this.musicQueue();
        if (q?.dispatcher?.audioPlayer) this.connection.subscribe(q.dispatcher.audioPlayer);
      } catch {}
    }
    if (this.connection && this.ownsConnection) {
      try { this.connection.destroy(); } catch {}
    }
    this.connection = null;
    this.ownsConnection = false;
    this.voiceChannelId = null;
    this.speaking = false;
  }

  destroy() {
    this._stopped = true;
    this._wakeLoop();
    try { this.audioPlayer.stop(true); } catch {}
    this._onUtteranceDone();
    if (this.connection && this.ownsConnection) {
      try { this.connection.destroy(); } catch {}
    }
    this.connection = null;
    this.voiceChannelId = null;
  }
}

module.exports = { TtsPlayer, RESUME_DELAY_MS };
