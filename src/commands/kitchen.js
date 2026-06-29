import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder } from 'discord.js';
import { config } from '../config.js';
import { guildState, save } from '../kitchen/state.js';
import { startRound, endRound } from '../kitchen/rounds.js';
import { rentFor } from '../kitchen/economy.js';
import { C, coins } from '../kitchen/format.js';

// Deterministic admin core for the game. Like /timeout, this is plain
// discord.js with permission gating; the LLM has no path here. These commands
// are the only way to point the game at a channel, set the language level, or
// drive rounds by hand.

export const kitchen = {
  data: new SlashCommandBuilder()
    .setName('kitchen')
    .setDescription('Admin controls for The Cooking Pit game.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((s) =>
      s.setName('channel')
        .setDescription('Set the channel the game runs in (current channel if omitted).')
        .addChannelOption((o) => o.setName('channel').setDescription('Game channel').addChannelTypes(ChannelType.GuildText)))
    .addSubcommand((s) =>
      s.setName('language')
        .setDescription('Set how coarse the customers and Gorgon Ramses get.')
        .addStringOption((o) => o.setName('level').setDescription('Profanity level').setRequired(true)
          .addChoices(
            { name: 'full \u2014 sailors welcome (default)', value: 'full' },
            { name: 'mild \u2014 light grumbling only', value: 'mild' },
            { name: 'clean \u2014 no swearing', value: 'clean' })))
    .addSubcommand((s) =>
      s.setName('round')
        .setDescription('Manually control rounds.')
        .addStringOption((o) => o.setName('action').setDescription('What to do').setRequired(true)
          .addChoices(
            { name: 'start', value: 'start' },
            { name: 'end (settle now)', value: 'end' },
            { name: 'status', value: 'status' })))
    .addSubcommand((s) =>
      s.setName('auto')
        .setDescription('Toggle automatic back-to-back rounds.')
        .addBooleanOption((o) => o.setName('enabled').setDescription('Auto-run rounds?').setRequired(true)))
    .addSubcommand((s) =>
      s.setName('reset')
        .setDescription('DANGER: wipe all wallets, stations and rounds for this server.')
        .addBooleanOption((o) => o.setName('confirm').setDescription('Must be true to proceed').setRequired(true))),

  async execute(interaction) {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply({ content: 'You need the Manage Server permission.', ephemeral: true });
    }
    const g = guildState(interaction.guildId);
    const sub = interaction.options.getSubcommand();

    if (sub === 'channel') {
      const ch = interaction.options.getChannel('channel') ?? interaction.channel;
      g.channelId = ch.id;
      save();
      return interaction.reply({ content: `\u2705 The Cooking Pit will run in <#${ch.id}>. ${g.autoRounds ? 'Auto-rounds are on \u2014 the kitchen opens shortly.' : 'Start a round with `/kitchen round start`.'}` });
    }

    if (sub === 'language') {
      g.language = interaction.options.getString('level', true);
      save();
      const blurb = { full: 'Sailors welcome \u2014 Ramses unleashed.', mild: 'Light grumbling only.', clean: 'Squeaky clean.' }[g.language];
      return interaction.reply({ content: `\u2705 Coarse-language level set to **${g.language}** \u2014 ${blurb}` });
    }

    if (sub === 'auto') {
      g.autoRounds = interaction.options.getBoolean('enabled', true);
      save();
      return interaction.reply({ content: `\u2705 Auto-rounds **${g.autoRounds ? 'enabled' : 'disabled'}**.` });
    }

    if (sub === 'round') {
      if (!g.channelId) return interaction.reply({ content: 'Set the game channel first with `/kitchen channel`.', ephemeral: true });
      const action = interaction.options.getString('action', true);

      if (action === 'start') {
        if (g.round?.active) return interaction.reply({ content: 'A round is already running. End it first with `/kitchen round end`.', ephemeral: true });
        await interaction.reply({ content: '\u{1F373} Opening the kitchen\u2026' });
        startRound(interaction.guildId);
        return;
      }
      if (action === 'end') {
        if (!g.round?.active) return interaction.reply({ content: 'No round is running.', ephemeral: true });
        await interaction.reply({ content: '\u{1F514} Closing the kitchen and settling up\u2026' });
        endRound(interaction.guildId);
        return;
      }
      // status
      const r = g.round;
      const players = Object.values(g.players);
      const embed = new EmbedBuilder()
        .setColor(C.info)
        .setTitle('\u{1F373} Cooking Pit \u2014 status')
        .addFields(
          { name: 'Channel', value: `<#${g.channelId}>`, inline: true },
          { name: 'Language', value: g.language, inline: true },
          { name: 'Auto-rounds', value: g.autoRounds ? 'on' : 'off', inline: true },
          { name: 'Round', value: r?.active ? `#${r.number} (ends <t:${Math.round(r.endsAt / 1000)}:R>)` : 'closed', inline: true },
          { name: 'Till', value: r?.active ? coins(r.till) : '\u2014', inline: true },
          { name: 'Ramses', value: r?.active ? (r.ramses ? '\u{1F525} in the kitchen' : 'no') : '\u2014', inline: true },
          { name: 'Players', value: `${players.length} known \u00b7 ${players.filter((p) => p.contributed > 0).length} cooking this round`, inline: true },
          { name: 'Rounds survived', value: `${g.stats.roundsSurvived}`, inline: true },
          { name: 'Busts', value: `${g.stats.busts}`, inline: true },
        );
      return interaction.reply({ embeds: [embed] });
    }

    if (sub === 'reset') {
      if (!interaction.options.getBoolean('confirm', true)) {
        return interaction.reply({ content: 'Reset cancelled \u2014 pass `confirm: true` to wipe everything.', ephemeral: true });
      }
      const channelId = g.channelId; // keep the channel binding
      g.players = {};
      g.round = null;
      g.stats = { roundsSurvived: 0, busts: 0 };
      g.channelId = channelId;
      save();
      return interaction.reply({ content: '\u{1F9F9} Wiped all wallets, stations, rounds and stats for this server.' });
    }
  },
};
