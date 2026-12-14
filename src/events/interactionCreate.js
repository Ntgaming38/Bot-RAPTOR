const { allowed } = require('../utils/commandPolicy');
const { report } = require('../utils/operations');
const { Events, MessageFlags } = require('discord.js');
const { errorEmbed } = require('../utils/embeds');

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction, client) {
    const id = interaction.customId || '';
    const run = fn => client.player?.context
      ? client.player.context.provide({ guild: interaction.guild }, fn)
      : fn();
    if (id.startsWith('rp:') || id.startsWith('fav:')) {
      try {
        const handler = id.startsWith('rp:') ? require('../utils/panelActions').handle : require('../commands/music/favorite').select;
        await run(() => handler(interaction, client));
      } catch (error) {
        report(client, 'component', interaction.guildId);
        console.error('[panel]', error?.message);
        const payload = { content: 'Không thực hiện được thao tác. Hãy mở lại /panel.', flags: MessageFlags.Ephemeral };
        if (interaction.replied) await interaction.followUp(payload).catch(() => {});
        else if (interaction.deferred) await interaction.editReply({ content: payload.content }).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      }
      return;
    }
    if (/^(musicpick|musicadd|historyplay):/.test(id)) {
      if (!(await allowed(interaction, client, 'play'))) return;
      if (id.startsWith('historyplay:') && !(await allowed(interaction, client, 'history'))) return;
      const voice = interaction.guild.members.me?.voice?.channelId;
      if (voice && voice !== interaction.member?.voice?.channelId) return interaction.reply({
        content: 'Hãy vào cùng phòng voice với bot.', flags: MessageFlags.Ephemeral,
      });
    }
    // 1) Lệnh slash — bọc trong player.context để nhạc chạy đúng guild
    if (interaction.isChatInputCommand()) {
      const cmd = client.commands.get(interaction.commandName);
      if (!cmd) return;
      try {
        if (!(await allowed(interaction, client, interaction.commandName))) return;
        await run(() => cmd.execute(interaction, client));
      } catch (err) {
        report(client, 'command', interaction.guildId, interaction.commandName);
        console.error(`[Lỗi lệnh /${interaction.commandName}]`, err);
        const payload = { embeds: [errorEmbed('Có lỗi khi chạy lệnh này.')], ephemeral: true };
        if (interaction.replied || interaction.deferred) await interaction.followUp(payload).catch(() => {});
        else await interaction.reply(payload).catch(() => {});
      }
      return;
    }

    // 2) Chọn loại ticket (select menu) + priority ticket + select-menu role + menu trợ giúp /help + bảng chọn bài nhạc
    if (interaction.isStringSelectMenu() && (interaction.customId === 'ticket-select' || interaction.customId === 'ticket-priority' || interaction.customId.startsWith('rps:') || interaction.customId.startsWith('help:') || interaction.customId.startsWith('musicpick:'))) {
      try {
        if (interaction.customId.startsWith('musicpick:')) {
          await require('../music/suggest').handlePickSelect(interaction, client);
        } else if (interaction.customId.startsWith('help:')) {
          await require('../utils/helpMenu').handleSelect(interaction);
        } else if (interaction.customId === 'ticket-priority') {
          await require('../utils/ticketsPro').handlePriority(interaction);
        } else if (interaction.customId.startsWith('rps:')) {
          const bid = interaction.customId.split(':')[1];
          try {
            const rb = require('../utils/roleBoards');
            const board = await rb.getBoard(interaction.guildId, bid);
            if (!board) {
              await interaction.reply({ content: 'Bảng này không còn tồn tại.', ephemeral: true }).catch(() => {});
              return;
            }
            const out = [];
            for (const roleId of interaction.values || []) {
              const item = (board.items || []).find((i) => i.roleId === roleId);
              if (!item) continue;
              const r = await rb.toggleBoardRole(interaction.guild, interaction.member, board, item);
              out.push(r.action === 'added' ? `+${r.role.name}` : r.action === 'removed' ? `−${r.role.name}` : `⚠ ${r.reason}`);
            }
            await interaction.reply({ content: out.join('\n').slice(0, 2000) || 'Xong.', ephemeral: true }).catch(() => {});
          } catch (e) {
            console.error('[rps]', e?.message);
          }
        } else {
          await require('../utils/tickets').handleSelect(interaction);
        }
      } catch (err) {
        console.error('[Lỗi select]', err);
        if (!interaction.replied) await interaction.reply({ embeds: [errorEmbed('Có lỗi khi xử lý.')], ephemeral: true }).catch(() => {});
      }
      return;
    }

    // 2b) Chọn người trên panel phòng voice tạm (cho phép / đá)
    if (interaction.isUserSelectMenu() && (interaction.customId || '').startsWith('tv:')) {
      try {
        await require('../utils/tempVoice').handleUserSelect(interaction);
      } catch (err) {
        console.error('[tempVoice select]', err);
        if (!interaction.replied) await interaction.reply({ content: 'Có lỗi khi xử lý.', ephemeral: true }).catch(() => {});
      }
      return;
    }

    // 3) Form lý do ticket (modal) + form phòng voice tạm
    if (interaction.isModalSubmit() && (interaction.customId || '').startsWith('tv-modal:')) {
      try {
        await require('../utils/tempVoice').handleModal(interaction);
      } catch (err) {
        console.error('[tempVoice modal]', err);
        if (!interaction.replied) await interaction.reply({ content: 'Có lỗi khi xử lý.', ephemeral: true }).catch(() => {});
      }
      return;
    }
    if (interaction.isModalSubmit() && (interaction.customId || '').startsWith('ticket-modal:')) {
      try {
        await require('../utils/tickets').handleModal(interaction);
      } catch (err) {
        console.error('[Lỗi modal]', err);
        if (!interaction.replied) await interaction.reply({ embeds: [errorEmbed('Không tạo được ticket.')], ephemeral: true }).catch(() => {});
      }
      return;
    }

    // 4) Nút bấm (giveaway + ticket + đánh giá + chọn role)
    if (interaction.isButton()) {
      const id = interaction.customId || '';
      try {
        if (id.startsWith('musicadd:')) {
          await require('../music/suggest').handleAddButton(interaction, client);
          return;
        }
        if (id.startsWith('historyplay:')) {
          await require('../music/history').handlePlayButton(interaction, client);
          return;
        }
        if (id.startsWith('tv:')) {
          await require('../utils/tempVoice').handleButton(interaction);
          return;
        }
        if (id.startsWith('role-toggle:')) {
          await require('../utils/rolePanels').handleToggle(interaction, id.split(':')[1]);
          return;
        }
        if (id.startsWith('rpb:')) {
          const [, bid, roleId] = id.split(':');
          try {
            const rb = require('../utils/roleBoards');
            const board = await rb.getBoard(interaction.guildId, bid);
            const item = board?.items?.find((i) => i.roleId === roleId);
            if (!board || !item) {
              await interaction.reply({ content: 'Bảng này không còn tồn tại.', ephemeral: true }).catch(() => {});
              return;
            }
            const r = await rb.toggleBoardRole(interaction.guild, interaction.member, board, item);
            const msg = r.action === 'added' ? `✅ Đã nhận role **${r.role.name}**!`
              : r.action === 'removed' ? `➖ Đã bỏ role **${r.role.name}**.`
              : `⚠️ ${r.reason}`;
            await interaction.reply({ content: msg, ephemeral: true }).catch(() => {});
          } catch (e) {
            console.error('[rpb]', e?.message);
          }
          return;
        }
        if (id.startsWith('giveaway-join:')) {
          await require('../utils/giveaways').handleJoin(interaction, id.split(':')[1]);
          return;
        }
        if (id === 'ticket-create') {
          await require('../utils/tickets').handleCreate(interaction);
          return;
        }
        if (id.startsWith('ticket-close')) {
          await require('../utils/tickets').handleClose(interaction);
          return;
        }
        if (id.startsWith('ticket-claim')) {
          await require('../utils/tickets').handleClaim(interaction);
          return;
        }
        if (id === 'ticket-unclaim') {
          await require('../utils/ticketsPro').handleUnclaim(interaction);
          return;
        }
        if (id === 'ticket-transcript' || id.startsWith('ticket-transcript')) {
          await require('../utils/tickets').handleTranscript(interaction);
          return;
        }
        if (id.startsWith('ticket-rate:')) {
          await require('../utils/tickets').handleRate(interaction);
          return;
        }
        if (id === 'ticket-reopen') {
          await require('../utils/ticketsPro').handleReopen(interaction);
          return;
        }
        if (id === 'ticket-delete') {
          await require('../utils/ticketsPro').handleDeleteNow(interaction);
          return;
        }
        if (id === 'welcome-accept') {
          // Nút đồng ý luật trên tin welcome → cấp role
          try {
            const st = await require('../utils/welcomeSettings').getWelcomeSettings(interaction.guildId).catch(() => null);
            if (!st?.acceptRoleId) {
              await interaction.reply({ content: 'Bảng này chưa cài role đồng ý luật.', ephemeral: true }).catch(() => {});
              return;
            }
            const member = interaction.member;
            if (member.roles.cache.has(st.acceptRoleId)) {
              await interaction.reply({ content: 'Bạn đã xác nhận rồi nhé!', ephemeral: true }).catch(() => {});
              return;
            }
            await member.roles.add(st.acceptRoleId).catch(() => null);
            if (!member.roles.cache.has(st.acceptRoleId)) {
              await interaction.reply({ content: '⚠️ Không gắn được role (bot thiếu quyền hoặc role cao hơn bot).', ephemeral: true }).catch(() => {});
              return;
            }
            await interaction.reply({ content: '✅ Đã xác nhận! Chào mừng bạn.', ephemeral: true }).catch(() => {});
          } catch (e) {
            console.error('[welcome-accept]', e?.message);
          }
          return;
        }
      } catch (err) {
        console.error('[Lỗi button]', err);
        if (!interaction.replied) await interaction.reply({ embeds: [errorEmbed('Có lỗi khi xử lý nút này.')], ephemeral: true }).catch(() => {});
      }
    }
  },
};
