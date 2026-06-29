import { SlashCommandBuilder } from 'discord.js';

export const ping = {
  data: new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Check that the bot is online and responsive.'),

  async execute(interaction) {
    const latency = Math.round(interaction.client.ws.ping);
    await interaction.reply({
      content: `Systems nominal. Gateway latency: ${latency}ms.`,
      ephemeral: true,
    });
  },
};
