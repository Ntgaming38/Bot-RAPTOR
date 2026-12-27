'use strict';
// One-time migration from 1.0.73. Only touch the current application's
// guild command and its verified board. No calls to the game manager.
const fs = require('node:fs/promises');
const path = require('node:path');
const { Routes, ApplicationCommandType } = require('discord.js');
const snow = v => typeof v === 'string' && /^[1-9]\d{16,19}$/.test(v);
let phase = 'waiting';

async function cleanup(client, dir, env) {
  const app = client.user.id;
  const file = path.join(dir, 'ark.json');
  const marker = path.join(dir, 'retired-1.0.73-' + app + '.json');
  let state;
  try {
    if (!(await fs.lstat(file)).isFile()) throw Error('Unexpected state file');
    state = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!snow(state?.guild) || !snow(state?.owner) || !Array.isArray(state.history) ||
        !Array.isArray(state.grants)) throw Error('Invalid legacy state');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const ids = new Set([state?.guild, (env.ARK_GUILD_ID || env.GUILD_ID || '').trim()].filter(snow));
  if (!ids.size) return;
  const guilds = [...ids].sort();
  const record = JSON.stringify({guilds});
  if (!state && await fs.readFile(marker, 'utf8').catch(() => '') === record) return;
  for (const guild of guilds) {
    const commands = await client.rest.get(Routes.applicationGuildCommands(app, guild));
    for (const cmd of commands) {
      if (cmd.name !== 'ark' || cmd.type !== ApplicationCommandType.ChatInput ||
          cmd.application_id !== app || cmd.guild_id !== guild || !snow(cmd.id)) continue;
      await client.rest.delete(Routes.applicationGuildCommand(app, guild, cmd.id))
        .catch(e => { if (e.code !== 10063) throw e; });
    }
  }
  if (state?.board) {
    const {channel, message} = state.board;
    if (!snow(channel) || !snow(message)) throw Error('Invalid board');
    try {
      const ch = await client.channels.fetch(channel);
      if (ch?.guildId !== state.guild) throw Error('Wrong guild');
      const msg = await ch.messages.fetch(message);
      if (msg.id !== message || msg.author.id !== app ||
          !msg.attachments.some(a => a.name === 'ark-asa.jpg')) throw Error('Unexpected board');
      await msg.delete();
    } catch (e) {
      if (![10003, 10008].includes(e.code)) throw e; // channel or message already gone
    }
  }
  await fs.mkdir(dir, {recursive:true, mode:0o700});
  // Preserve the old access list and audit log privately, without pairing data.
  if (state) {
    const {guild,owner,grants,history} = state;
    await fs.writeFile(path.join(dir, 'archive-1.0.73-' + Date.now() + '.json'),
      JSON.stringify({guild,owner,grants,history}), {mode:0o600, flag:'wx'});
    await fs.unlink(file);
  }
  await fs.writeFile(marker, record, {mode:0o600});
}
async function retire(client, dir = path.join(__dirname, '../../data'), env = process.env) {
  phase = 'running';
  try {
    await cleanup(client, dir, env);
    phase = 'clean';
  } catch (e) {
    phase = 'pending';
    console.warn('[migration 1.0.73] Sẽ thử lại khi khởi động', e.code || e.name);
  }
  return phase;
}
module.exports = {retire, status: () => phase};
