import { writeFile, rename, mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { config } from '../config.js';

// The single source of truth for the game. Everything authoritative — wallets,
// owned stations, the till, round state — lives here and is owned by
// deterministic code only. The LLM never reaches into this object.
//
// Persistence is a plain JSON file with debounced atomic writes (temp file +
// rename). No native deps, trivially inspectable/editable — which is exactly
// the kind of "scuffed is a loveletter" hackability this project likes. Swap
// for SQLite later if a guild gets huge; the access is all through this module.

const FILE = resolve(config.kitchen.dataFile);

const store = { guilds: {} };
let loaded = false;
let saveTimer = null;
let dirty = false;

function blankGuild() {
  return {
    channelId: config.kitchen.channelId || null, // env pin by default; /kitchen channel overrides
    language: config.kitchen.defaultLanguage, // 'full' | 'mild' | 'clean'
    autoRounds: config.kitchen.autoRounds,
    players: {}, // userId -> player
    round: null, // round object, or null between rounds
    stats: { roundsSurvived: 0, busts: 0 },
  };
}

/**
 * The channel the game is allowed to operate in for this guild. A per-guild
 * channel set via `/kitchen channel` wins; otherwise the boot-time env pin
 * (KITCHEN_CHANNEL_ID) applies; otherwise null (game inert until pinned).
 */
export function channelFor(g) {
  return g.channelId || config.kitchen.channelId || null;
}

export function blankPlayer(name) {
  return {
    name,
    wallet: 0,
    stations: [], // [{ name, command }]
    contributed: 0, // coins this player brought into the till this round
    lastCookAt: 0,
    claim: null, // order id they've reserved
  };
}

/** Load state from disk once at startup. Safe to call repeatedly. */
export async function loadState() {
  if (loaded) return;
  try {
    const raw = await readFile(FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.guilds) {
      Object.assign(store, parsed);
    }
    console.log(`[kitchen] state loaded from ${FILE}`);
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[kitchen] load failed, starting fresh:', err.message);
    else console.log('[kitchen] no save file yet; starting fresh');
  }
  loaded = true;
}

/** Get (creating if needed) the state bag for a guild. */
export function guildState(guildId) {
  if (!store.guilds[guildId]) store.guilds[guildId] = blankGuild();
  return store.guilds[guildId];
}

/** Iterate every known guild's state. */
export function allGuilds() {
  return Object.entries(store.guilds);
}

/** Mark state changed; a write is scheduled (debounced). */
export function save() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(flush, config.kitchen.saveDebounceMs);
  // Don't keep the process alive just for a pending save.
  if (saveTimer.unref) saveTimer.unref();
}

/** Force an immediate write (used on shutdown). */
export async function flush() {
  saveTimer = null;
  if (!dirty) return;
  dirty = false;
  try {
    await mkdir(dirname(FILE), { recursive: true });
    const tmp = `${FILE}.tmp`;
    await writeFile(tmp, JSON.stringify(store, null, 2), 'utf8');
    await rename(tmp, FILE); // atomic on the same filesystem
  } catch (err) {
    console.error('[kitchen] save failed:', err.message);
    dirty = true; // try again next tick
  }
}
