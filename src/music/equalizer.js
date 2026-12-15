const { Transform, pipeline } = require('node:stream');
const { StreamType } = require('discord-player');
const { inTransition } = require('./monitor');

const names = Object.freeze({
  off: 'Âm gốc', bassboost: 'Bass Boost', nightcore: 'Nightcore', vaporwave: 'Slowed', karaoke: 'Karaoke',
});
const states = new WeakMap();
const current = q => states.get(q)?.preset ?? 'off';

// discord-player 7 giải mã thành PCM stereo 48 kHz, signed 16-bit little endian.
// Giảm tín hiệu chung ở giữa, giữ lại 25% để bản mono vẫn nghe được.
function karaokeStage(state) {
  let tail = Buffer.alloc(0);
  return new Transform({
    highWaterMark: 3840, // 20 ms
    transform(chunk, encoding, done) {
      if (!tail.length && chunk.length % 4 === 0 && state.preset !== 'karaoke') return done(null, chunk);
      const data = tail.length ? Buffer.concat([tail, chunk]) : chunk;
      const end = data.length - data.length % 4;
      tail = end === data.length ? Buffer.alloc(0) : Buffer.from(data.subarray(end));
      const frames = data.subarray(0, end);
      if (state.preset === 'karaoke') {
        for (let i = 0; i < end; i += 4) {
          const l = frames.readInt16LE(i), r = frames.readInt16LE(i + 2);
          const center = Math.round((l + r) * 0.375);
          frames.writeInt16LE(l - center, i);
          frames.writeInt16LE(r - center, i + 2);
        }
      }
      done(null, frames);
    },
    flush(done) { done(null, tail); },
  });
}

// Chỉ một tầng Karaoke cho mỗi luồng. Khi đổi bài, discord-player giữ cấu hình
// EQ và tốc độ trong hàng chờ, còn chế độ Karaoke được lấy từ cùng hàng chờ đó.
async function afterCreateStream(source, q, track) {
  const state = { preset: current(q), track };
  const output = karaokeStage(state);
  states.set(q, state);
  // Dừng cả hai đầu khi bỏ bài. Dispatcher đã theo dõi lỗi của nguồn DSP.
  pipeline(source, output, () => { state.track = null; });
  return { stream: output, type: StreamType.Raw };
}

function configure(eq, resampler, preset) {
  const rate = preset === 'nightcore' ? 60000 : preset === 'vaporwave' ? 38400 : 48000;
  // Dùng tốc độ tuyệt đối. Sau khi sang bài mới, bộ resampler có thể nhớ
  // sampleRate cũ mà không nhớ tên hiệu ứng.
  if (resampler.sampleRate !== rate) resampler.setSampleRate(rate);
  const gain = preset === 'bassboost' ? 0.25 : 0;
  eq.setEQ([0, 1, 2].map(band => ({ band, gain })));
}

// Không dùng ffmpeg.setFilters ở đây. v7 gọi triggerReplay, mở lại URL và
// có thể phát PlayerSkip ngay cả khi lời gọi trả về true.
function apply(q, preset) {
  if (typeof preset !== 'string' || !Object.hasOwn(names, preset)) {
    return { error: 'Hiệu ứng không hợp lệ.', status: 400 };
  }
  if (!q?.currentTrack || q.deleted || q.node.isPaused() || !q.isPlaying()) {
    return { error: 'Hãy phát hoặc tiếp tục phát nhạc trước khi đổi EQ.' };
  }
  const state = states.get(q);
  if (inTransition(q) || q.node.isBuffering?.() || state?.track !== q.currentTrack) {
    return { error: 'Âm thanh chưa sẵn sàng. Hãy thử lại khi bài đang phát.' };
  }
  const { equalizer, resampler } = q.filters;
  if (!equalizer || !resampler || equalizer.disabled || resampler.disabled || equalizer.destroyed || resampler.destroyed) {
    return { error: 'Luồng hiện tại không hỗ trợ đổi EQ.' };
  }
  if (state.preset === preset) return { message: 'Đang dùng ' + names[preset] + '.' };
  try {
    configure(equalizer, resampler, preset);
    state.preset = preset;
    return { message: 'Đã chọn ' + names[preset] + '.' };
  } catch {
    try { configure(equalizer, resampler, state.preset); } catch {}
    return { error: 'Chưa đổi được EQ. Thử lại hoặc dùng /musiccheck.' };
  }
}

module.exports = { names, current, afterCreateStream, apply };
