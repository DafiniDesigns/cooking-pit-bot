import { EmbedBuilder } from 'discord.js';
import { config } from '../config.js';
import { save, blankPlayer } from './state.js';
import { findStation, DEFAULT_STATIONS, normalizeCommand, cleanStationName, payment, stationPrice, rentFor } from './economy.js';
import { resolveTarget, waitingOrders } from './customers.js';
import { judgeCook } from './judge.js';
import { startRound } from './rounds.js';
import { ordersEmbed, walletEmbed, clean, coins, C } from './format.js';

// All player-facing !commands. Pure game logic on top of the deterministic
// store; the only LLM touch is judgeCook() inside the cook handler.

function ensurePlayer(g, userId, name) {
  if (!g.players[userId]) g.players[userId] = blankPlayer(name);
  g.players[userId].id = userId;
  if (name) g.players[userId].name = name;
  return g.players[userId];
}

export async function handleJoin(ctx) {
  const p = ensurePlayer(ctx.g, ctx.userId, ctx.displayName);
  save();
  if (!ctx.g.round?.active) {
    return `\u{1F44B} You\u2019re clocked in, **${p.name}**. The kitchen\u2019s closed right now \u2014 hang tight for the next round${ctx.g.autoRounds ? '' : ' (an admin starts it with `/kitchen round`)'}.`;
  }
  return `\u{1F44B} Welcome to the pit, **${p.name}**! Check \`!orders\`, then cook with \`!saucepan\`, \`!blender\` or \`!deepfryer\`. \`!help\` for everything.`;
}

export function handleOrders(ctx) {
  if (!ctx.g.round?.active) return '\u{1F6AA} The kitchen is closed. No orders right now.';
  return { embeds: [ordersEmbed(ctx.g.round, ctx.g)] };
}

export function handleWallet(ctx) {
  const p = ensurePlayer(ctx.g, ctx.userId, ctx.displayName);
  const round = ctx.g.round?.active ? ctx.g.round : null;
  const activeCount = Object.values(ctx.g.players).filter((x) => x.contributed > 0).length;
  const rent = round ? rentFor(activeCount, round.number) : 0;
  return { embeds: [walletEmbed(p, round, rent)] };
}

export async function handleStations(ctx) {
  const p = ensurePlayer(ctx.g, ctx.userId, ctx.displayName);
  const lines = [
    '**Communal stations** (everyone):',
    DEFAULT_STATIONS.map((s) => `\u2022 \`!${s.command}\` \u2014 ${s.name}`).join('\n'),
    '',
    '**Your private stations:**',
    p.stations.length ? p.stations.map((s) => `\u2022 \`!${s.command}\` \u2014 ${s.name}`).join('\n') : '\u2014 none yet. Earn coins, then `!buy <name>`.',
    '',
    `Wallet: ${coins(p.wallet)} \u00b7 a station costs ${coins(stationPrice())}.`,
  ].join('\n');

  // "Whispered" — DM it. Fall back to channel if their DMs are closed.
  try {
    await ctx.message.author.send(lines);
    return '\u{1F4EC} Sent your station list to your DMs.';
  } catch {
    return { content: `(couldn\u2019t DM you \u2014 here it is)\n${lines}` };
  }
}

export function handleTake(ctx) {
  if (!ctx.g.round?.active) return '\u{1F6AA} Kitchen\u2019s closed.';
  const p = ensurePlayer(ctx.g, ctx.userId, ctx.displayName);
  const id = parseInt(ctx.argStr, 10);
  if (Number.isNaN(id)) return 'Usage: `!take <order number>` (see `!orders`).';
  const order = waitingOrders(ctx.g.round).find((o) => o.id === id);
  if (!order) return `No waiting order **#${id}**.`;
  if (order.claimedBy && order.claimedBy !== ctx.userId) return `Order #${id} is already claimed by someone else.`;
  // release any previous claim
  if (p.claim != null) {
    const prev = ctx.g.round.orders.find((o) => o.id === p.claim);
    if (prev && prev.claimedBy === ctx.userId) prev.claimedBy = null;
  }
  order.claimedBy = ctx.userId;
  p.claim = id;
  save();
  return `\u{1F511} You\u2019ve claimed order **#${id}** (${order.descriptor}). Cook for it with any station.`;
}

export async function handleBuy(ctx) {
  const p = ensurePlayer(ctx.g, ctx.userId, ctx.displayName);
  const name = cleanStationName(ctx.argStr);
  if (!name) return 'Usage: `!buy <station name>` \u2014 e.g. `!buy deep fryer` or `!buy alchemical bench of dry aging`.';

  const command = normalizeCommand(name);
  if (!command) return 'That name has no usable letters or numbers in it.';
  if (command.length > 32) return 'That station name is a bit much \u2014 keep it under ~32 characters once spaces are stripped.';

  if (DEFAULT_STATIONS.some((s) => s.command === command)) return `\`!${command}\` is a communal station \u2014 you\u2019ve already got it for free.`;
  if (p.stations.some((s) => s.command === command)) return `You already own **${name}** (\`!${command}\`).`;

  const price = stationPrice();
  if (p.wallet < price) return `That costs ${coins(price)} but your wallet only holds ${coins(p.wallet)}. Cook more first.`;

  p.wallet -= price;
  p.stations.push({ name, command });
  save();
  return `\u{1F6D2} Bought **${name}**! It\u2019s yours alone now: use it with \`!${command} <ingredients>\`. (Wallet: ${coins(p.wallet)})`;
}

export function handleHelp(ctx) {
  const embed = new EmbedBuilder()
    .setColor(C.info)
    .setTitle('\u{1F373} The Cooking Pit \u2014 how to play')
    .setDescription(
      'Serve customers what they want, get paid, make rent, and pocket the profit to buy fancier kit.',
    )
    .addFields(
      { name: '!join', value: 'Clock in for the round.' },
      { name: '!orders', value: 'See who\u2019s waiting and what they want.' },
      { name: '!take #<n>', value: 'Reserve an order so nobody else grabs it.' },
      { name: '!<station> [#<n>] <ingredients>', value: 'Cook for an order. Ingredients are comma-separated. Communal: `!saucepan`, `!blender`, `!deepfryer`. The LLM judges fit + creativity. ~' + Math.round(config.kitchen.cookCooldownSeconds / 60) + 'm cooldown between cooks.' },
      { name: '!stations', value: 'DMs you your station list.' },
      { name: '!wallet', value: 'Your coins, the shared till, and rent due.' },
      { name: '!buy <name>', value: 'Buy a private station. Its name becomes its command and tells the chef-AI what it does. ' + coins(stationPrice()) + ' each.' },
    )
    .setFooter({ text: 'Make rent each round or the kitchen busts and your kit is repossessed. Watch for Gorgon Ramses.' });
  return { embeds: [embed] };
}

// --- The cook (the one handler that calls the LLM) --------------------------
export async function handleCook(ctx, station) {
  const g = ctx.g;
  if (!g.round?.active) return '\u{1F6AA} The kitchen\u2019s closed \u2014 no cooking right now.';
  const p = ensurePlayer(g, ctx.userId, ctx.displayName);

  // explicit target? "#3 chicken, batter"
  let argStr = ctx.argStr;
  let explicitId = null;
  const m = argStr.match(/^#?(\d+)\b[\s,]*/);
  if (m) { explicitId = parseInt(m[1], 10); argStr = argStr.slice(m[0].length); }

  const ingredients = argStr.trim();
  if (!ingredients) return `What are you putting in the **${station.name}**? Try \`!${station.command} chicken, paprika, hope\`.`;

  const target = resolveTarget(g.round, p, explicitId);
  if (!target) return '\u{1F634} Nobody\u2019s waiting on an order right now. Check `!orders`.';
  if (target.error === 'claimed') return `Order #${explicitId} is claimed by someone else. Pick another or wait.`;

  // Cooldown is enforced in the router BEFORE we get here. Stamp it now that a
  // real cook is going through.
  p.lastCookAt = Date.now();
  target.claimedBy = ctx.userId; // lock it for the duration of judging
  save();

  await ctx.message.channel.sendTyping().catch(() => {});

  const verdict = await judgeCook({
    order: target,
    station,
    ingredients,
    ramsesActive: !!g.round.ramses,
    language: g.language,
  });

  // Re-check the order is still servable (could have expired during the call).
  if (target.status !== 'waiting') {
    return `\u23f3 ${target.name} got tired of waiting and left before you could plate up. Brutal.`;
  }

  const { paid, refused, satisfaction } = payment(target, verdict.quality, verdict.fit, g.round.ramses);

  if (refused) {
    target.status = 'refused';
    g.round.refused += 1;
  } else {
    target.status = 'served';
    g.round.served += 1;
    g.round.till += paid;
    p.contributed += paid;
  }
  if (p.claim === target.id) p.claim = null;
  save();

  // Build the result card.
  const stars = '\u2605'.repeat(Math.round((satisfaction || 0) * 5)).padEnd(5, '\u2606');
  const embed = new EmbedBuilder()
    .setColor(refused ? C.warn : g.round.ramses ? C.special : C.money)
    .setTitle(`${refused ? '\u274C' : '\u2705'} ${p.name} served #${target.id} \u2014 ${clean(verdict.dish, g)}`)
    .setDescription(`**${target.descriptor}** wanted *${target.want}*.`)
    .addFields(
      { name: 'Satisfaction', value: `${stars}`, inline: true },
      { name: refused ? 'Payment' : 'Paid', value: refused ? 'NOTHING \u2014 stormed off' : coins(paid), inline: true },
      { name: 'Reaction', value: clean(verdict.reaction, g) || '\u2014' },
    );

  if (g.round.ramses && verdict.ramsesLine) {
    embed.addFields({ name: '\u{1F525} Gorgon Ramses', value: clean(verdict.ramsesLine, g) });
  }

  // Quiet hint about whether the kitchen is on track for rent.
  const activeCount = Object.values(g.players).filter((x) => x.contributed > 0).length;
  const rent = rentFor(activeCount, g.round.number);
  embed.setFooter({ text: `Till ${coins(g.round.till).slice(3)} / rent ${coins(rent).slice(3)} \u00b7 ${verdict.source === 'llm' ? 'judged by the chef' : 'judged offline'}` });

  return { embeds: [embed] };
}
