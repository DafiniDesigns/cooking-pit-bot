import { EmbedBuilder } from 'discord.js';
import { config } from '../config.js';
import { guildState, allGuilds, save, channelFor } from './state.js';
import { spawnInitialBatch, spawnTick, sweepExpired } from './customers.js';
import { rentFor, splitPayout } from './economy.js';
import { C, coins } from './format.js';

// Round lifecycle + the periodic tick. This is all deterministic: the model has
// no say in whether rent is met, who busts, or how the till is split.

let clientRef = null;
let tickTimer = null;

export function attachClient(client) {
  clientRef = client;
}

async function announce(guildId, payload) {
  const g = guildState(guildId);
  const channelId = channelFor(g);
  if (!clientRef || !channelId) return;
  try {
    const ch = await clientRef.channels.fetch(channelId);
    if (ch?.isTextBased()) await ch.send(payload);
  } catch (err) {
    console.error('[kitchen:announce]', err?.message ?? err);
  }
}

function rollRamses() {
  return Math.random() < config.kitchen.ramsesChance;
}

/** Begin a new round in a guild. */
export function startRound(guildId) {
  const g = guildState(guildId);
  const number = (g.round?.number ?? g.stats.roundsSurvived) + 1;

  // Reset per-round player counters.
  for (const p of Object.values(g.players)) {
    p.contributed = 0;
    p.claim = null;
  }

  g.round = {
    active: true,
    number,
    startedAt: Date.now(),
    endsAt: Date.now() + config.kitchen.roundMinutes * 60_000,
    till: 0,
    ramses: rollRamses(),
    orders: [],
    nextOrderId: 1,
    lastSpawnAt: 0,
    served: 0,
    left: 0,
    refused: 0,
  };
  spawnInitialBatch(g.round);
  save();

  const embed = new EmbedBuilder()
    .setColor(g.round.ramses ? C.special : C.info)
    .setTitle(`\u{1F373} The Cooking Pit \u2014 Round ${number} is OPEN`)
    .setDescription(
      `The doors are open and customers are filing in. Check \`!orders\`, grab a station, and cook.\n` +
        `Round runs ~${config.kitchen.roundMinutes} minutes. Make rent or it all burns down.`,
    )
    .addFields({ name: 'New here?', value: '`!join` to clock in, then `!help` for the ropes.' });
  if (g.round.ramses) {
    embed.addFields({ name: '\u{1F525} GORGON RAMSES IS IN', value: 'He is FURIOUS. Quality will suffer under the screaming \u2014 but paying customers tip like maniacs. High risk, huge money.' });
  }
  announce(guildId, { embeds: [embed] });
  return g.round;
}

/** Settle a round: pay rent from the till, then split profit or bust. */
export function endRound(guildId) {
  const g = guildState(guildId);
  const round = g.round;
  if (!round || !round.active) return;
  round.active = false;

  const activeIds = Object.entries(g.players).filter(([, p]) => p.contributed > 0).map(([id]) => id);
  const rent = rentFor(activeIds.length, round.number);
  const till = round.till;

  if (till < rent) {
    // BUST. Wipe purchased stations, reset wallets to zero, back to communal kit.
    for (const p of Object.values(g.players)) {
      p.stations = [];
      p.wallet = 0;
      p.contributed = 0;
      p.claim = null;
    }
    g.stats.busts += 1;
    g.round = null;
    save();

    const embed = new EmbedBuilder()
      .setColor(C.warn)
      .setTitle('\u{1F4A5} GAME OVER \u2014 RENT NOT MET')
      .setDescription(
        `The till held ${coins(till)} but rent was ${coins(rent)}. The landlord is **not** amused.\n\n` +
          `Every purchased station has been **repossessed**. Wallets wiped. You\u2019re back to the communal saucepan, blender and deep fryer.\n\n` +
          `*"Right, you absolute shower \u2014 OUT. We start again. Try cooking something edible this time."*`,
      )
      .setFooter({ text: `Busts in this kitchen: ${g.stats.busts}` });
    announce(guildId, { embeds: [embed] });
    return { busted: true, till, rent };
  }

  // Survived. Rent paid; split the remainder.
  const profit = till - rent;
  const split = splitPayout(profit, g.players, config.kitchen.payoutMode);
  for (const [id, amount] of Object.entries(split)) {
    if (g.players[id]) g.players[id].wallet += amount;
  }
  g.stats.roundsSurvived += 1;
  g.round = null;
  save();

  const lines = Object.entries(split)
    .sort((a, b) => b[1] - a[1])
    .map(([id, amt]) => `\u2022 ${g.players[id]?.name ?? id}: +${coins(amt).slice(3)}`)
    .join('\n') || '\u2014 nobody cooked this round.';

  const embed = new EmbedBuilder()
    .setColor(C.money)
    .setTitle('\u{1F514} Round closed \u2014 rent paid, doors locked')
    .setDescription(
      `Till: ${coins(till)} \u00b7 Rent: ${coins(rent)} \u00b7 **Profit: ${coins(profit)}**\n` +
        `Served ${round.served} \u00b7 walked out ${round.left} \u00b7 refused ${round.refused}.`,
    )
    .addFields({ name: 'Cuts paid to wallets', value: lines })
    .setFooter({ text: `Rounds survived: ${g.stats.roundsSurvived}. Spend it with !buy <station name>.` });
  announce(guildId, { embeds: [embed] });
  return { busted: false, till, rent, profit, split };
}

// --- Periodic tick ----------------------------------------------------------
// One interval drives spawning, patience expiry, round end, and (if enabled)
// auto-starting the next round.
async function tick() {
  for (const [guildId, g] of allGuilds()) {
    if (!g.channelId) continue; // not set up yet
    const round = g.round;

    if (round?.active) {
      const left = sweepExpired(round);
      if (left.length) {
        round.left += left.length;
        save();
      }
      const spawned = spawnTick(round);
      if (spawned.length) save();

      if (Date.now() >= round.endsAt) {
        endRound(guildId);
      }
    } else if (g.autoRounds) {
      startRound(guildId);
    }
  }
}

export function startScheduler() {
  if (tickTimer) return;
  tickTimer = setInterval(() => { tick().catch((e) => console.error('[kitchen:tick]', e)); }, config.kitchen.tickSeconds * 1000);
  if (tickTimer.unref) tickTimer.unref();
}
