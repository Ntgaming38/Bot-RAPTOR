const { SlashCommandBuilder } = require('discord.js');
const { open } = require('../../utils/helpMenu');
module.exports = {
  group: 'utility',
  data: new SlashCommandBuilder().setName('help').setDescription('Mở hướng dẫn lệnh, giải trí và ví của bạn').setDMPermission(false),
  execute(i, client) {
    return open(i, client);
  },
};
