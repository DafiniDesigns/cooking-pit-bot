import { config } from '../config.js';
import { guildState, channelFor } from './state.js';
import { findStation } from './economy.js';
import * as H from './handlers.js';

// Routes !commands in the configured game channel to handlers. Returns true if
// it consumed the message, false otherwise. (No banter layer here — this is
// let other systems handle it.

const PREFIX = config.kitchen.prefix;

const FIXED = {
  join: H.handleJoin,
  orders: H.handleOrders,
  menu: H.handleOrders,
  wallet: H.handleWallet,
  bal: H.handleWallet,
  stations: H.handleStations,
  take: H.handleTake,
  claim: H.handleTake,
  buy: H.handleBuy,
  help: H.handleHelp,
};

function fmtRemaining(ms) {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

export async function handleKitchenMessage(message) {
  if (message.author.bot) return false;
  if (!message.guildId) return false;

  const g = guildState(message.guildId);
  const channelId = channelFor(g);
  if (!channelId || message.channelId !== channelId) return false;

  const content = message.content ?? '';
  if (!content.startsWith(PREFIX)) return false; // normal chat passes through

  const body = content.slice(PREFIX.length).trim();
  if (!body) return false;
  const space = body.search(/\s/);
  const name = (space === -1 ? body : body.slice(0, space)).toLowerCase();
  const argStr = space === -1 ? '' : body.slice(space + 1).trim();

  const ctx = {
    message,
    g,
    userId: message.author.id,
    displayName: message.member?.displayName ?? message.author.username,
    argStr,
  };

  try {
    // Fixed commands first.
    const fixed = FIXED[name];
    if (fixed) {
      const reply = await fixed(ctx);
      if (reply) await message.reply(reply).catch(() => {});
      return true;
    }

    // Otherwise: is it a station the player may use?
    const player = g.players[message.author.id];
    const station = findStation(player, name);
    if (station) {
      // Cooldown gate (cook commands only).
      const last = player?.lastCookAt ?? 0;
      const waitMs = config.kitchen.cookCooldownSeconds * 1000;
      const remaining = waitMs - (Date.now() - last);
      if (remaining > 0) {
        await message.reply(`\u23f3 You\u2019re still catching your breath \u2014 **${fmtRemaining(remaining)}** until you can cook again.`).catch(() => {});
        return true;
      }
      const reply = await H.handleCook(ctx, station);
      if (reply) await message.reply(reply).catch(() => {});
      return true;
    }

    // A private station name they don't own? Tell them gently. (Only if it
    // looks like a station attempt — letters only, no spaces handled above.)
    // We don't know every possible station name, so just ignore unknowns
    // unless it's plausibly a buy typo. Stay quiet to avoid spam.
    return false;
  } catch (err) {
    console.error('[kitchen:router]', err);
    await message.reply('\u{1F525} Something caught fire in the kitchen code. The error\u2019s been logged.').catch(() => {});
    return true;
  }
}
