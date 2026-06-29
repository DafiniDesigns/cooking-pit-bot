import { config } from '../config.js';
import { ARCHETYPES, DISHES, NAME_PARTS } from './archetypes.js';

// Customers are built deterministically from the archetype/dish tables, so the
// game is fully playable with zero LLM calls and the economy stays balanced.
// The LLM's job comes later, at cook time, where creativity actually matters.

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}
function rint(min, max) {
  return Math.floor(min + Math.random() * (max - min + 1));
}
function weightedArchetype() {
  const total = ARCHETYPES.reduce((s, a) => s + a.weight, 0);
  let r = Math.random() * total;
  for (const a of ARCHETYPES) {
    if ((r -= a.weight) <= 0) return a;
  }
  return ARCHETYPES[0];
}

/** Build one customer order object and append it to the round. */
export function spawnOrder(round) {
  const archetype = weightedArchetype();
  const dish = pick(DISHES);
  const descriptor = pick(archetype.descriptors);
  const name = `${pick(NAME_PARTS.first)} ${pick(NAME_PARTS.last)}`;
  const request = pick(archetype.templates).replaceAll('{want}', dish.want);

  const order = {
    id: round.nextOrderId++,
    archetype, // full archetype object (has the mechanical numbers)
    descriptor,
    name,
    request,
    want: dish.want,
    themes: dish.themes,
    stationHint: dish.stationHint,
    payBase: rint(archetype.payBase[0], archetype.payBase[1]),
    patienceMs: archetype.patienceMin * 60_000,
    spawnedAt: Date.now(),
    claimedBy: null,
    status: 'waiting', // waiting -> served | refused | left
  };
  round.orders.push(order);
  return order;
}

/** Orders still waiting to be served. */
export function waitingOrders(round) {
  return round.orders.filter((o) => o.status === 'waiting');
}

/**
 * Mark customers who've run out of patience as 'left'. Returns the list that
 * just left this sweep (for announcing / stats).
 */
export function sweepExpired(round) {
  const now = Date.now();
  const left = [];
  for (const o of round.orders) {
    if (o.status === 'waiting' && now - o.spawnedAt > o.patienceMs) {
      o.status = 'left';
      left.push(o);
    }
  }
  return left;
}

/**
 * Spawn logic for one tick: top up toward the concurrent cap on a cadence.
 * Returns the orders spawned this tick.
 */
export function spawnTick(round) {
  const k = config.kitchen;
  const now = Date.now();
  const waiting = waitingOrders(round).length;
  if (waiting >= k.maxConcurrentOrders) return [];
  if (now - (round.lastSpawnAt ?? 0) < k.spawnIntervalMs) return [];

  round.lastSpawnAt = now;
  return [spawnOrder(round)];
}

/** The opening rush when a round begins. */
export function spawnInitialBatch(round) {
  const spawned = [];
  for (let i = 0; i < config.kitchen.initialOrders; i++) spawned.push(spawnOrder(round));
  round.lastSpawnAt = Date.now();
  return spawned;
}

/** Resolve which order a player is cooking for. */
export function resolveTarget(round, player, explicitId) {
  const waiting = waitingOrders(round);
  if (waiting.length === 0) return null;

  if (explicitId != null) {
    const o = waiting.find((x) => x.id === explicitId);
    if (!o) return null;
    if (o.claimedBy && o.claimedBy !== player.id) return { error: 'claimed' };
    return o;
  }
  // their own claim, if still waiting
  if (player.claim != null) {
    const claimed = waiting.find((x) => x.id === player.claim && (x.claimedBy === player.id || x.claimedBy == null));
    if (claimed) return claimed;
  }
  // else the oldest unclaimed order
  const unclaimed = waiting.find((x) => x.claimedBy == null);
  return unclaimed ?? waiting[0];
}
