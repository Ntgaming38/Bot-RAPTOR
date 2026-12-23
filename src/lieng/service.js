const { PermissionFlagsBits: P, ChannelType, MessageFlags } = require('discord.js');
const { store: defaultStore } = require('../casino/store');
const { check, GameError } = require('../casino/game');
const game = require('./game');
const view = require('./view');
const warn = (e) => console.warn('[lieng]', e.message);
const url = (gid, t) => 'https://discord.com/channels/' + gid + '/' + t.config.channelId + '/' + t.messageId;

function validate(guild, cfg, s) {
  const channel = guild.channels.cache.get(cfg.channelId);
  check(channel?.type === ChannelType.GuildText, 'Chọn một kênh văn bản cho Liêng.');
  check(
    !s.config.enabled || (cfg.channelId !== s.config.channelId && cfg.channelId !== s.round?.channelId),
    'Kênh này đã dành cho Tài Xỉu. Hãy chọn kênh riêng cho Liêng.',
  );
  const perms = channel.permissionsFor(guild.members.me);
  check(
    perms?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks, P.AttachFiles, P.ReadMessageHistory]),
    'Bot cần quyền xem kênh, đọc lịch sử, gửi tin, nhúng liên kết và đính kèm tệp.',
  );
  if (cfg.placement === 'pin') check(perms.has(P.PinMessages), 'Bot thiếu quyền ghim tin nhắn.');
  return channel;
}

// Bỏ qua người đã rời server hoặc mất quyền xem kênh trước khi thu cược mới.
async function unavailablePlayers(guild, channel, t) {
  const excluded = new Set();
  await Promise.all(t.seats.filter(p => !p.bot).map(async p => {
    const member = await guild.members.fetch(p.id).catch(e => {
      if (e.code !== 10007) throw e;
      return null;
    });
    if (!member || member.user.bot || !channel.permissionsFor(member)?.has([P.ViewChannel, P.ReadMessageHistory]))
      excluded.add(p.id);
  }));
  return excluded;
}

function createService(store = defaultStore, now = Date.now, render = view.board) {
  const locks = new Map(),
    jobs = new Map(),
    boards = new Map(),
    moves = new Map();
  function serial(gid, fn) {
    const work = (locks.get(gid) || Promise.resolve()).catch(() => {}).then(fn);
    locks.set(gid, work);
    return work.finally(() => {
      if (locks.get(gid) === work) locks.delete(gid);
    });
  }
  function schedule(guild, t, retry = false, message) {
    const gid = guild.id;
    clearTimeout(jobs.get(gid));
    jobs.delete(gid);
    if (!t?.config.enabled) {
      boards.delete(gid);
      return;
    }
    const old = boards.get(gid);
    const link = message && view.tableLink(gid)?.data.url;
    boards.set(gid, {
      channel: t.config.channelId,
      id: t.messageId,
      placement: t.config.placement,
      last: old?.id === t.messageId ? old.last : now(),
      // Chỉ xác nhận khi Discord trả về tin nhắn có đúng nút của bàn này.
      large: !!link && message.id === t.messageId &&
        !!message.components?.some(row => row.components.some(b => b.label === 'Mở bàn lớn' && b.url === link)),
    });
    let when = game.deadline(t);
    if (retry) when = now() + 5000;
    if (!when) return;
    const timer = setTimeout(() => sync(guild).catch(warn), Math.max(10, when - now()));
    jobs.set(gid, timer.unref());
  }
  async function remove(guild, t) {
    if (!t?.messageId) return;
    const ch = guild.channels.cache.get(t.config.channelId);
    const msg = await ch?.messages.fetch(t.messageId);
    if (msg?.author.id === guild.client.user.id) await msg.delete();
  }

  // Gửi và ghim trước, chỉ thay ID nếu bàn cũ vẫn đúng. Không xóa tin của thành viên.
  async function replace(guild, s, cfg, reset) {
    const old = s.lieng,
      t = structuredClone(old || game.fresh());
    if (reset) {
      check(!t.hand, 'Hãy chờ ván Liêng kết thúc trước khi đổi cài đặt.');
      t.config = cfg;
      game.resetTable(t);
    }
    let msg, saved;
    try {
      if (cfg.enabled) {
        const channel = validate(guild, cfg, s);
        msg = await channel.send({
          ...(await render({ ...s, lieng: t }, guild.id)),
          flags: MessageFlags.SuppressNotifications,
        });
        if (cfg.placement === 'pin') await msg.pin();
      }
      saved = await store.update(guild.id, (state) => {
        check(
          state.lieng?.messageId === old?.messageId && state.lieng?.revision === old?.revision,
          'Bàn đã thay đổi. Vui lòng thử lại.',
        );
        if (cfg.enabled) validate(guild, cfg, state);
        // Giữ nguyên bàn và hàng chờ khi chỉ thay tin trên Discord.
        const live = (state.lieng ??= game.fresh());
        if (reset) {
          live.config = cfg;
          game.resetTable(live);
        }
        live.messageId = msg?.id || '';
      });
    } catch (e) {
      if (msg) await msg.delete().catch(warn);
      throw e;
    }
    clearTimeout(moves.get(guild.id));
    moves.delete(guild.id);
    schedule(guild, saved.lieng, false, msg);
    await remove(guild, old).catch((e) => {
      if (e.code !== 10008) warn(e);
    });
    return saved;
  }
  async function publish(guild, s) {
    const t = s.lieng;
    if (!t?.config.enabled) return schedule(guild, t);
    const ch = validate(guild, t.config, s);
    let message;
    try {
      message = await ch.messages.edit(t.messageId, await render(s, guild.id));
    } catch (e) {
      if (e.code !== 10008) throw e;
      return replace(guild, s, t.config, false);
    }
    schedule(guild, t, false, message);
  }
  function configure(guild, input) {
    return serial(guild.id, async () => replace(guild, await store.read(guild.id), game.config(input), true));
  }
  function sync(guild, moveFrom, restart = false) {
    return serial(guild.id, async () => {
      let state;
      try {
        state = await store.read(guild.id);
        const t = state.lieng;
        if (!t?.config.enabled) return schedule(guild, t);
        const expired = (game.deadline(t) || Infinity) <= now();
        if (expired) {
          // Không xử thua nếu bot vừa ngừng hoặc lệnh đang bảo trì.
          const channel = (t.hand || t.nextAt) && validate(guild, t.config, state);
          const policy = require('../utils/commandPolicy');
          const settings = channel ? await policy.readPolicy(guild.id) : null;
          const suspended =
            channel && (!settings || policy.reason(settings, { data: { name: 'lieng' }, group: 'fun' }));
          const excluded = t.nextAt && !suspended ? await unavailablePlayers(guild, channel, t) : undefined;
          state = await store.update(guild.id, (s) => {
            if (!s.lieng?.config.enabled) return false;
            if (s.lieng.revision !== t.revision) return false;
            if (s.lieng.hand && (restart || suspended)) return game.finish(s, now(), true);
            if (s.lieng.nextAt && suspended) return game.pause(s.lieng);
            try {
              return game.tick(s, now(), excluded);
            } catch (e) {
              if (!(e instanceof GameError) || !t.hand || !s.lieng.hand) throw e;
              game.finish(s, now(), true);
            }
          });
        }
        if (moveFrom && state.lieng.messageId === moveFrom && state.lieng.config.placement === 'sticky')
          return await replace(guild, state, state.lieng.config, false);
        await publish(guild, state);
      } catch (e) {
        if ((state?.lieng?.hand || state?.lieng?.nextAt) && (e instanceof GameError || [10003, 50001, 50013].includes(e.code))) {
          state = await store
            .update(guild.id, (s) => {
              if (s.lieng?.revision !== state.lieng.revision) return false;
              if (s.lieng.nextAt) return game.pause(s.lieng);
              if (!s.lieng.hand) return false;
              game.finish(s, now(), true);
            })
            .catch((err) => {
              warn(err);
              return state;
            });
        }
        if (state && !state.lieng?.hand && (e instanceof GameError || [10003, 50001, 50013].includes(e.code))) {
          schedule(guild, state.lieng);
          throw e;
        }
        if (state) schedule(guild, state.lieng, true);
        else {
          clearTimeout(jobs.get(guild.id));
          jobs.set(guild.id, setTimeout(() => sync(guild).catch(warn), 10000).unref());
        }
        throw e;
      }
    });
  }
  function perform(guild, channelId, user, action, rev, messageId) {
    return serial(guild.id, async () => {
      const state = await store.update(guild.id, (s) => {
        const t = s.lieng;
        check(t?.config.enabled && t.config.channelId === channelId, 'Hãy mở /lieng trong đúng kênh.');
        check(
          t.revision === rev && (!messageId || messageId === t.messageId),
          'Bàn đã thay đổi. Hãy bấm lại trên bảng mới.',
        );
        const at = now();
        check(at < (game.deadline(t) || Infinity), 'Lượt đã hết hạn.');
        if (['call', 'raise', 'fold', 'all'].includes(action.type)) game.act(s, user.id, action, at);
        else game.lobby(s, user, action, at);
      });
      // Không lặp giao dịch đã lưu nếu Discord chậm hoặc tạm thời mất kết nối.
      try {
        await publish(guild, state);
      } catch (e) {
        warn(e);
        schedule(guild, state.lieng, true);
      }
      return state;
    });
  }
  function onChat(message) {
    const guild = message.guild,
      b = boards.get(guild.id);
    if (!b || b.placement !== 'sticky' || b.channel !== message.channelId || message.system || moves.has(guild.id))
      return;
    moves.set(
      guild.id,
      setTimeout(
        () => {
          moves.delete(guild.id);
          if (boards.get(guild.id)?.id === b.id) sync(guild, b.id).catch(warn);
        },
        Math.max(1500, b.last + 30000 - now()),
      ).unref(),
    );
  }
  function channelDeleted(channel) {
    const guild = channel.guild;
    if (!guild || boards.get(guild.id)?.channel !== channel.id) return;
    serial(guild.id, async () => {
      const state = await store.update(guild.id, (s) => {
        const t = s.lieng;
        if (t?.config.channelId !== channel.id) return false;
        if (t.hand) game.finish(s, now(), true);
        t.config.enabled = false;
        t.config.channelId = '';
        t.messageId = '';
        game.resetTable(t);
      });
      schedule(guild, state.lieng);
    }).catch(warn);
  }
  function onDelete(message) {
    if (message.guild && boards.get(message.guild.id)?.id === message.id) sync(message.guild).catch(warn);
  }
  async function start(client) {
    let ids;
    try {
      ids = await store.active();
    } catch (e) {
      setTimeout(() => start(client).catch(warn), 30000).unref();
      throw e;
    }
    for (const id of ids) {
      const guild = client.guilds.cache.get(id);
      if (guild) await sync(guild, null, true).catch(warn);
    }
  }
  function hasLargeBoard() {
    return [...boards.values()].some(b => b.large);
  }
  return { configure, perform, sync, start, onChat, onDelete, channelDeleted, hasLargeBoard };
}
module.exports = { createService, service: createService(), url, validate };
