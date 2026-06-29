import { config } from '../config.js';

// All money lives here. The LLM produces a quality/fit verdict (0..100 each);
// this module is the ONLY place a verdict becomes coins. Keeping that mapping
// here, deterministic and inspectable, is the economic half of the security
// wall: no model output can mint money or skip rent.

// --- Station naming ---------------------------------------------------------
// "deep fryer" -> "deepfryer"; "Alchemical Bench of Dry-Aging!" ->
// "alchemicalbenchofdryaging". The normalized form becomes the command; the
// original (cleaned) text is kept as the station's display name and is what we
// hand the LLM so it can interpret what the station *does*.
export function normalizeCommand(raw) {
  return String(raw)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, ''); // strip spaces, punctuation, accents
}

export function cleanStationName(raw) {
  return String(raw).trim().replace(/\s+/g, ' ').slice(0, 60);
}

/** Communal stations everyone always has. */
export const DEFAULT_STATIONS = config.kitchen.defaultStations.map((name) => ({
  name,
  command: normalizeCommand(name),
}));

/** Resolve a station the player is allowed to use, by command, or null. */
export function findStation(player, command) {
  const owned = (player?.stations ?? []).find((s) => s.command === command);
  if (owned) return owned;
  return DEFAULT_STATIONS.find((s) => s.command === command) ?? null;
}

// --- Payment ----------------------------------------------------------------
// satisfaction in 0..1 from the LLM's fit/quality. Weighted toward fit (did you
// make what they asked for) with quality (how good/creative) as the lever that
// earns the creativity tip.
export function satisfaction(quality, fit) {
  const q = clamp01(quality / 100);
  const f = clamp01(fit / 100);
  return clamp01(0.6 * f + 0.4 * q);
}

/**
 * Convert a verdict into coins for one served customer.
 * Returns { paid, refused } — refused customers pay nothing and storm off.
 */
export function payment(order, quality, fit, ramsesActive) {
  const sat = satisfaction(quality, fit);
  const a = order.archetype;

  if (sat < a.refuse) {
    return { paid: 0, refused: true, satisfaction: sat };
  }

  const q = clamp01(quality / 100);
  // Creativity tip scales with how much quality exceeds the "just adequate" line.
  const creativity = Math.max(0, q - 0.5) * 2; // 0 at q<=0.5, 1 at q=1
  const tip = a.tip + creativity * a.creativityBonus;

  let paid = order.payBase * sat * tip;
  if (ramsesActive) paid *= config.kitchen.ramsesPayMultiplier;

  return { paid: Math.max(0, Math.round(paid)), refused: false, satisfaction: sat };
}

// --- Rent & payouts ---------------------------------------------------------
/** Rent due for a round, scaling with how many cooks were active. */
export function rentFor(activeCount, roundNumber) {
  const k = config.kitchen;
  const base = k.rentBase + k.rentPerPlayer * Math.max(1, activeCount);
  const escalated = base * (1 + k.rentEscalation * Math.max(0, roundNumber - 1));
  return Math.round(escalated);
}

/**
 * Split (till - rent) among contributors.
 * mode 'contribution' weights by coins each player brought in; 'equal' splits
 * evenly among everyone who cooked at least once. Returns userId -> coins.
 */
export function splitPayout(profit, players, mode) {
  const out = {};
  if (profit <= 0) return out;

  const entries = Object.entries(players).filter(([, p]) => p.contributed > 0);
  if (entries.length === 0) return out;

  if (mode === 'equal') {
    const each = Math.floor(profit / entries.length);
    for (const [id] of entries) out[id] = each;
    distributeRemainder(out, profit, entries[0][0]);
    return out;
  }

  // contribution-weighted (default)
  const total = entries.reduce((s, [, p]) => s + p.contributed, 0);
  let topId = entries[0][0];
  let topContrib = -1;
  for (const [id, p] of entries) {
    out[id] = Math.floor((profit * p.contributed) / total);
    if (p.contributed > topContrib) { topContrib = p.contributed; topId = id; }
  }
  distributeRemainder(out, profit, topId);
  return out;
}

function distributeRemainder(out, profit, recipientId) {
  const handed = Object.values(out).reduce((s, n) => s + n, 0);
  const left = profit - handed;
  if (left > 0) out[recipientId] = (out[recipientId] ?? 0) + left;
}

export const stationPrice = () => config.kitchen.stationPrice;

function clamp01(n) {
  if (Number.isNaN(n)) return 0;
  return Math.min(1, Math.max(0, n));
}
