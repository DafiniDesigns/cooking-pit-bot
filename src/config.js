import 'dotenv/config';

function required(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`[config] Missing required env var: ${name}`);
    process.exit(1);
  }
  return v;
}

export const config = {
  discordToken: required('DISCORD_TOKEN'),
  clientId: required('DISCORD_CLIENT_ID'),
  devGuildId: process.env.DEV_GUILD_ID || null,

  anthropicApiKey: required('ANTHROPIC_API_KEY'),

  // CVD-safe canonical cyan, used for the /kitchen admin embeds.
  accentColor: 0x22d3ee,

  // --- The Cooking Pit (game) ----------------------------------------------
  // Every deterministic knob lives here. The economy is built so none of these
  // let the LLM touch money — the model only ever judges flavour.
  kitchen: {
    prefix: process.env.KITCHEN_PREFIX || '!',
    model: process.env.KITCHEN_MODEL || 'claude-haiku-4-5', // lower model, judged output
    judgeMaxTokens: Number(process.env.KITCHEN_JUDGE_MAX_TOKENS || 320),

    // Pin the game to one channel at boot, the same way SAGE pins its banter
    // channel. When set, every command, customer, Ramses line, and round
    // announcement is confined here. Admins can still override per-guild at
    // runtime with `/kitchen channel #x`. Leave blank to require that command.
    channelId: process.env.KITCHEN_CHANNEL_ID || null,

    // Shared daily output-token cap for the judge. When spent, the offline
    // scorer takes over and the kitchen stays open with zero API calls.
    dailyTokenBudget: Number(process.env.KITCHEN_DAILY_TOKEN_BUDGET || 200000),

    dataFile: process.env.KITCHEN_DATA_FILE || './data/kitchen.json',
    saveDebounceMs: 1500,

    // Rounds
    autoRounds: (process.env.KITCHEN_AUTO_ROUNDS ?? 'true') !== 'false',
    roundMinutes: Number(process.env.KITCHEN_ROUND_MINUTES || 360), // ~quarterly/day
    tickSeconds: Number(process.env.KITCHEN_TICK_SECONDS || 30),

    // Customers
    initialOrders: Number(process.env.KITCHEN_INITIAL_ORDERS || 3),
    maxConcurrentOrders: Number(process.env.KITCHEN_MAX_ORDERS || 8),
    spawnIntervalMs: Number(process.env.KITCHEN_SPAWN_SECONDS || 120) * 1000,

    // Cooking
    cookCooldownSeconds: Number(process.env.KITCHEN_COOK_COOLDOWN_SECONDS || 180),
    defaultStations: (process.env.KITCHEN_DEFAULT_STATIONS || 'saucepan,blender,deep fryer')
      .split(',').map((s) => s.trim()).filter(Boolean),

    // Economy
    rentBase: Number(process.env.KITCHEN_RENT_BASE || 200),
    rentPerPlayer: Number(process.env.KITCHEN_RENT_PER_PLAYER || 100),
    rentEscalation: Number(process.env.KITCHEN_RENT_ESCALATION || 0.05), // +5%/round survived
    stationPrice: Number(process.env.KITCHEN_STATION_PRICE || 150),
    payoutMode: process.env.KITCHEN_PAYOUT_MODE || 'contribution', // 'contribution' | 'equal'

    // Gorgon Ramses
    ramsesChance: Number(process.env.KITCHEN_RAMSES_CHANCE || 0.15), // per round
    ramsesPayMultiplier: Number(process.env.KITCHEN_RAMSES_PAY_MULT || 2.5),

    // Coarse language: 'full' | 'mild' | 'clean'
    defaultLanguage: process.env.KITCHEN_LANGUAGE || 'full',
  },
};
