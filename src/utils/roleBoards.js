const fs = require('node:fs');
const path = require('node:path');
const { writeJsonAtomic, readJson } = require('./jsonStore');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, MessageFlags } = require('discord.js');
const { describe, themes } = require('./roleView');
const { embed } = require('./embeds');

const FILE = path.join(__dirname, '..', '..', 'data', 'role-boards.json');
const MAX_ITEMS = 25; // Discord: 5 hàng x 5 nút
const MAX_BOARDS = 10;

function loadAll() {
  try {
    if (!fs.existsSync(FILE)) return {};
    return readJson(FILE, {});
  } catch { return {}; }
}
function saveAll(db) {
  writeJsonAtomic(FILE, db);
}
function useMongo() {
  try {
    return require('../db').isMongo();
  } catch { return false; }
}
const norm = (s) => String(s || '').trim().toLowerCase();

async function listBoards(guildId) {
  if (useMongo()) {
    const { RoleBoard } = require('../db');
    return (await RoleBoard.find({ guildId }).lean().catch(() => []))
      .map((b) => ({ id: String(b._id), name: b.name, channelId: b.channelId, itemCount: (b.items || []).length }));
  }
  return Object.values(loadAll()[guildId] || {}).map((b) => ({ id: b.id, name: b.name, channelId: b.channelId, itemCount: (b.items || []).length }));
}

async function getBoard(guildId, nameOrId) {
  if (useMongo()) {
    const { RoleBoard } = require('../db');
    const q = { guildId };
    if (/^[0-9a-f]{24}$/i.test(String(nameOrId || ''))) {
      return (await RoleBoard.findOne({ ...q, _id: nameOrId }).lean().catch(() => null)) || null;
    }
    return (await RoleBoard.find({ guildId }).lean().catch(() => []))
      .find((b) => norm(b.name) === norm(nameOrId)) || null;
  }
  const boards = loadAll()[guildId] || {};
  return boards[nameOrId] || Object.values(boards).find((b) => norm(b.name) === norm(nameOrId)) || null;
}

// Tìm bảng: theo tên, hoặc bảng duy nhất nếu chỉ có 1
async function resolveBoard(guildId, name) {
  const boards = useMongo()
    ? await require('../db').RoleBoard.find({ guildId }).lean().catch(() => [])
    : Object.values(loadAll()[guildId] || {});
  if (name) return boards.find((b) => norm(b.name) === norm(name)) || null;
  if (boards.length === 1) return boards[0];
  return boards.length ? 'MANY' : null;
}

async function createBoard(guildId, { name, channelId, title, description, theme = 'arcade', display = 'buttons' }) {
  const clean = String(name || '').trim().slice(0, 50);
  if (!clean) throw new Error('no-name');
  if (useMongo()) {
    const { RoleBoard } = require('../db');
    const count = await RoleBoard.countDocuments({ guildId }).catch(() => 0);
    if (count >= MAX_BOARDS) throw new Error('limit');
    if (await RoleBoard.findOne({ guildId, name: { $regex: `^${clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' } })) {
      throw new Error('exists');
    }
    const doc = await RoleBoard.create({ guildId, name: clean, channelId: channelId || null, title: title || null, description: description || null, theme, display, items: [] });
    return doc.toObject();
  }
  const all = loadAll();
  all[guildId] = all[guildId] || {};
  if (Object.keys(all[guildId]).length >= MAX_BOARDS) throw new Error('limit');
  if (Object.values(all[guildId]).some((b) => norm(b.name) === norm(clean))) throw new Error('exists');
  const id = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  all[guildId][id] = { id, name: clean, channelId: channelId || null, messageId: null, title: title || null, description: description || null, theme, display, items: [] };
  saveAll(all);
  return all[guildId][id];
}

async function saveBoard(guildId, boardId, patch) {
  const clean = {};
  for (const [k, v] of Object.entries(patch)) {
    if (v !== undefined) clean[k] = v;
  }
  if (useMongo()) {
    const { RoleBoard } = require('../db');
    await RoleBoard.updateOne({ guildId, _id: boardId }, { $set: clean });
    return getBoard(guildId, boardId);
  }
  const all = loadAll();
  if (!all[guildId]?.[boardId]) return null;
  all[guildId][boardId] = { ...all[guildId][boardId], ...clean };
  saveAll(all);
  return all[guildId][boardId];
}

async function deleteBoard(guildId, boardId) {
  const board = await getBoard(guildId, boardId);
  if (useMongo()) {
    const { RoleBoard } = require('../db');
    await RoleBoard.deleteOne({ guildId, _id: boardId }).catch(() => {});
  } else {
    const all = loadAll();
    if (all[guildId]) {
      delete all[guildId][boardId];
      saveAll(all);
    }
  }
  return board;
}

function boardIdOf(board) {
  return String(board._id || board.id);
}

function buildRows(board, width, withEmoji) {
  const rows = [];
  const items = board.items || [];
  for (let i = 0; i < items.length && rows.length < 5; i += width) {
    const row = new ActionRowBuilder();
    for (const it of items.slice(i, i + width)) {
      const btn = new ButtonBuilder()
        .setCustomId(`rpb:${boardIdOf(board)}:${it.roleId}`)
        .setLabel((it.label || 'Role').slice(0, 80))
        .setStyle(ButtonStyle.Secondary);
      if (withEmoji && it.emoji) {
        try { btn.setEmoji(it.emoji); } catch {}
      }
      row.addComponents(btn);
    }
    rows.push(row);
  }
  return rows;
}

function buildPanel(board, guild, { withEmoji = true, attach = true } = {}) {
  const v = describe(board,guild);
  const theme = themes.find(t => t.value === board.theme);
  const bid = boardIdOf(board);
  const thumb = board.thumbnailUrl || guild.iconURL?.({ size:256 });
  const card = embed({ title:v.title, description:v.description, color:theme?.color,
    thumbnail:thumb, footer:v.footer, timestamp:v.classic });
  if (!v.classic) card.setAuthor({ name:'RAPTOR   /   ' + v.count + ' ROLE' });
  const files = [], rows = [];
  const look = require('./messageStyle').clean(board.look);
  require('./messageStyle').apply(card,look);
  const useArt = attach && !look?.banner;
  if (useArt && theme && !v.classic) {
    files.push({ attachment:path.join(__dirname,'../../assets/music',theme.value+'.webp'), name:'roles.webp', description:theme.name });
    card.setImage('attachment://roles.webp');
  } else if (useArt && board.rainbowBar !== false && v.classic) {
    files.push({ attachment:path.join(__dirname,'../../assets/rainbow.png'), name:'rainbow.png' });
    card.setImage('attachment://rainbow.png');
  }
  if (v.count && v.select) {
    const menu = new StringSelectMenuBuilder().setCustomId('rps:' + bid)
      .setPlaceholder(v.placeholder.slice(0,150)).setMinValues(1).setMaxValues(v.max);
    for (const it of board.items.slice(0,25)) {
      const name = guild.roles?.cache?.get(it.roleId)?.name || it.label || 'Role';
      const opt = new StringSelectMenuOptionBuilder().setLabel((it.label || name).slice(0,100))
        .setValue(it.roleId).setDescription((it.note || 'Nhận hoặc gỡ ' + name).slice(0,100));
      if (withEmoji && it.emoji) {
        try { opt.setEmoji(it.emoji); } catch { /* Giữ nhãn khi emoji không hợp lệ. */ }
      }
      menu.addOptions(opt);
    }
    rows.push(new ActionRowBuilder().addComponents(menu));
  } else if (!v.reactions) rows.push(...buildRows(board,v.width,withEmoji));
  if (v.count && v.mine) rows.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('rpi:' + bid).setLabel('Role của tôi').setStyle(ButtonStyle.Primary)));
  return { embeds:[card], components:rows, files, allowedMentions:{ parse:[] } };
}

// So khớp emoji reaction với item (unicode hoặc custom <:name:id>)
function matchItemEmoji(items, reaction) {
  const customId = reaction.emoji.id ? `<:${reaction.emoji.name}:${reaction.emoji.id}>` : null;
  return (items || []).find((it) => {
    if (!it.emoji) return false;
    if (customId && (it.emoji === customId || it.emoji.endsWith(`:${reaction.emoji.id}>`))) return true;
    return it.emoji === reaction.emoji.name || it.emoji === reaction.emoji.toString();
  }) || null;
}

async function renderBoard(client, guildId, nameOrId) {
  const board = typeof nameOrId === 'object' ? nameOrId : await getBoard(guildId, nameOrId);
  if (!board?.channelId || !board.items?.length) return null;
  const guild = await client.guilds.fetch(guildId).catch(() => null);
  if (!guild) return null;
  const ch = await guild.channels.fetch(board.channelId).catch(() => null);
  if (!ch?.isTextBased()) {
    console.warn('[rolepanel] không tìm thấy kênh', board.channelId);
    return null;
  }
  const display = board.display || 'buttons';
  const bid = boardIdOf(board);
  const attach = ch.permissionsFor?.(guild.members?.me)?.has('AttachFiles') !== false;
  let previous;
  if (board.messageId) {
    try { previous = await ch.messages.fetch(board.messageId); }
    catch (err) {
      // Chỉ đăng lại khi tin cũ đã bị xóa. Lỗi quyền hoặc mạng không được tạo bản sao.
      if (err.code !== 10008) throw err;
    }
  }
  const send = async (withEmoji, allowFiles) => {
    const data = buildPanel(board,guild,{ withEmoji,attach:allowFiles });
    if (previous) return previous.edit({ ...data, attachments:[] });
    return ch.send(data);
  };
  let msg;
  try { msg = await send(true,attach); }
  catch (err) {
    if (err.code === 50013 && attach) msg = await send(true,false);
    else if (err.code === 50035) {
      // Emoji không hợp lệ vẫn giữ nguyên kiểu menu.
      msg = await send(false,attach);
    } else throw err;
  }
  if (msg) {
    if (display === 'reactions') {
      // Thả sẵn reaction để member chỉ việc bấm
      for (const it of (board.items || []).slice(0, 20)) {
        if (it.emoji) await msg.react(it.emoji).catch(() => {});
      }
    }
    if (msg.id !== board.messageId) {
      if (useMongo()) {
        const { RoleBoard } = require('../db');
        await RoleBoard.updateOne({ guildId, _id: bid }, { $set: { messageId: msg.id } }).catch(() => {});
      } else {
        const all = loadAll();
        if (all[guildId]?.[bid]) {
          all[guildId][bid].messageId = msg.id;
          saveAll(all);
        }
      }
    }
  }
  return msg;
}

// Tìm board theo messageId (cho reaction events)
async function findBoardByMessage(guildId, messageId) {
  if (useMongo()) {
    const { RoleBoard } = require('../db');
    return (await RoleBoard.findOne({ guildId, messageId }).lean().catch(() => null)) || null;
  }
  return Object.values(loadAll()[guildId] || {}).find((b) => b.messageId === messageId) || null;
}

// Lõi toggle dùng chung: kiểm tra verify/limit/exclusive/quyền bot
// Trả về { action: 'added'|'removed'|'denied', reason?, role? }
async function toggleBoardRole(guild, member, board, item) {
  const role = await guild.roles.fetch(item.roleId).catch(() => null);
  if (!role) return { action: 'denied', reason: 'Role này không còn tồn tại.' };
  if (role.managed || role.id === guild.id) return { action: 'denied', reason: 'Role này không thể tự nhận.' };
  const me = guild.members.me;
  if (!me?.permissions.has('ManageRoles')) return { action: 'denied', reason: 'Bot thiếu quyền Manage Roles.' };
  if (role.position >= me.roles.highest.position) {
    return { action: 'denied', reason: 'Role này cao hơn role bot (kéo role bot lên trên).' };
  }
  // Verify role: phải có role X mới được chọn
  if (board.requiredRoleId && !member.roles.cache.has(board.requiredRoleId)) {
    const req = await guild.roles.fetch(board.requiredRoleId).catch(() => null);
    return { action: 'denied', reason: `Cần có role **${req ? req.name : 'xác minh'}** trước (bấm bảng verify).` };
  }
  if (member.roles.cache.has(role.id)) {
    const updated = await member.roles.remove(role).catch(() => null);
    if (!updated) return { action:'denied', reason:'Không gỡ được role. Hãy kiểm tra quyền của bot.' };
    return { action:'removed',role,updated };
  }
  // Exclusive: bỏ các role khác cùng bảng
  if (board.exclusive) {
    for (const it of board.items || []) {
      if (it.roleId !== role.id && member.roles.cache.has(it.roleId)) {
        const updated = await member.roles.remove(it.roleId).catch(() => null);
        if (!updated) return { action:'denied', reason:'Không gỡ được role cũ để đổi lựa chọn.' };
        member = updated;
      }
    }
  } else if ((board.maxPicks || 0) > 0) {
    // Giới hạn số role/bảng/người
    const mine = (board.items || []).filter((it) => member.roles.cache.has(it.roleId)).length;
    if (mine >= board.maxPicks) {
      return { action: 'denied', reason: `Mỗi người chỉ được chọn tối đa ${board.maxPicks} role ở bảng này.` };
    }
  }
  // discord.js trả về bản sao GuildMember trước khi bộ nhớ đệm nhận sự kiện cập nhật.
  const updated = await member.roles.add(role).catch(() => null);
  if (!updated) return { action:'denied', reason:'Không gắn được role (kiểm tra phân quyền).' };
  return { action:'added', role, updated };
}

async function handleChoice(i) {
  await i.deferReply({ flags:MessageFlags.Ephemeral });
  const [kind,bid,id] = i.customId.split(':');
  const reply = content => i.editReply({ content:content.slice(0,2000), allowedMentions:{parse:[]} });
  const board = await getBoard(i.guildId,bid);
  if (!board || (board.messageId && board.messageId !== i.message?.id) ||
      (board.channelId && board.channelId !== i.channelId)) return reply('Bảng này đã thay đổi. Hãy dùng bảng mới nhất.');
  if (kind === 'rpi') {
    const mine = board.items.filter(it => i.member.roles.cache.has(it.roleId));
    return reply(mine.length ? '**Role của bạn trên bảng này**\n' + mine.map(it => '<@&'+it.roleId+'>').join('  ') :
      'Bạn chưa chọn role nào trên bảng này.');
  }
  const ids = [...new Set(kind === 'rps' ? i.values : [id])];
  if (ids.length > describe(board,i.guild).max) return reply('Số role đã chọn vượt giới hạn của bảng.');
  let member = i.member;
  const lines = [];
  for (const roleId of ids) {
    const item = board.items.find(it => it.roleId === roleId);
    if (!item) { lines.push('Role này không còn trong bảng.'); continue; }
    const result = await toggleBoardRole(i.guild,member,board,item);
    if (result.updated) member = result.updated;
    lines.push(result.action === 'denied' ? '⚠️ ' + result.reason :
      (result.action === 'added' ? '✅ Đã nhận ' : '➖ Đã bỏ ') + '<@&' + roleId + '>');
  }
  return reply(lines.join('\n') || 'Hãy chọn một role.');
}

module.exports = { handleChoice, buildPanel, listBoards, getBoard, resolveBoard, createBoard, saveBoard, deleteBoard, renderBoard, findBoardByMessage, toggleBoardRole, matchItemEmoji, MAX_ITEMS, MAX_BOARDS };
