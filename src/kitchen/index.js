import { loadState, flush } from './state.js';
import { attachClient, startScheduler } from './rounds.js';
export { handleKitchenMessage } from './router.js';

// Boot the game: load persisted state, wire the client for announcements, and
// start the periodic tick (spawns, patience, round settlement, auto-rounds).
export async function initKitchen(client) {
  await loadState();
  attachClient(client);
  startScheduler();
  console.log('[kitchen] The Cooking Pit is open for business.');

  // Best-effort save on shutdown so nobody loses their hard-earned deep fryer.
  const bye = async () => { await flush(); process.exit(0); };
  process.once('SIGINT', bye);
  process.once('SIGTERM', bye);
}
