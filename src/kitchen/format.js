import { EmbedBuilder } from 'discord.js';
import { config } from '../config.js';
import { enforce } from './filter.js';

// CVD-safe palette + ALWAYS a text label / emoji, never colour alone to carry
// meaning (red-green colourblind friendly). Cyan = info, amber = warning/risk,
// violet = special/Ramses, blue = money/economy.
export const C = {
  info: 0x22d3ee, // cyan
  warn: 0xf59e0b, // amber
  special: 0x8b5cf6, // violet
  money: 0x3b82f6, // blue
  bad: 0xf59e0b, // reuse amber for "bad" — paired with ✖/words, not red
};

export function coins(n) {
  return `\u{1FA99} ${n}`; // 🪙 n
}

/** Apply the guild's language setting to any text headed for chat. */
export function clean(text, guild) {
  return enforce(text, guild.language);
}

export function ordersEmbed(round, guild) {
  const waiting = round.orders.filter((o) => o.status === 'waiting');
  const embed = new EmbedBuilder()
    .setColor(C.info)
    .setTitle(`\u{1F4CB} Orders \u2014 Round ${round.number}`)
    .setFooter({ text: `${waiting.length} waiting \u00b7 till ${coins(round.till).slice(3)} \u00b7 cook with !<station> #<n> <ingredients>` });

  if (round.ramses) embed.setDescription('\u{1F525} **GORGON RAMSES IS IN THE KITCHEN** \u2014 quality suffers, but the money is *insane.*');

  if (waiting.length === 0) {
    embed.addFields({ name: 'No customers right now', value: 'Wipe down the counter. More will wander in.' });
    return embed;
  }

  for (const o of waiting.slice(0, 12)) {
    const mins = Math.max(0, Math.round((o.patienceMs - (Date.now() - o.spawnedAt)) / 60000));
    const claimed = o.claimedBy ? ' \u2014 \u{1F511} claimed' : '';
    embed.addFields({
      name: `#${o.id} \u00b7 ${o.descriptor}${claimed}`,
      value: `${clean(o.request, guild)}\n*wants: ${o.want}* \u00b7 \u23f3 ~${mins}m`,
    });
  }
  return embed;
}

export function walletEmbed(player, round, rent) {
  const embed = new EmbedBuilder()
    .setColor(C.money)
    .setTitle('\u{1F4B0} Your Kitchen')
    .addFields(
      { name: 'Your wallet', value: coins(player.wallet), inline: true },
      { name: 'You brought in (this round)', value: coins(player.contributed), inline: true },
      { name: 'Owned stations', value: player.stations.length ? player.stations.map((s) => `!${s.command}`).join(', ') : '\u2014 (communal only)' },
    );
  if (round) {
    const left = Math.max(0, Math.round((round.endsAt - Date.now()) / 60000));
    embed.addFields(
      { name: 'Shared till', value: coins(round.till), inline: true },
      { name: 'Rent due', value: coins(rent), inline: true },
      { name: 'Round ends in', value: `~${left}m`, inline: true },
    );
  } else {
    embed.setFooter({ text: 'Kitchen is between rounds.' });
  }
  return embed;
}
