// Standalone smoke test of the deterministic game engine. Mocks the Anthropic
// client and a Discord message so we never touch the network. Run: node test/smoke.mjs
import assert from 'node:assert';

// Dummy env so config.js doesn't exit.
process.env.DISCORD_TOKEN = 'x';
process.env.DISCORD_CLIENT_ID = 'x';
process.env.ANTHROPIC_API_KEY = 'x';
process.env.KITCHEN_DATA_FILE = './data/test-kitchen.json';
process.env.KITCHEN_RAMSES_CHANCE = '0'; // deterministic: no Ramses unless we force it

const pass = [];
const t = (name, fn) => { fn(); pass.push(name); console.log('  \u2713', name); };

// ---- economy --------------------------------------------------------------
const economy = await import('../src/kitchen/economy.js');
console.log('economy:');

t('normalizeCommand strips spaces & punctuation', () => {
  assert.equal(economy.normalizeCommand('deep fryer'), 'deepfryer');
  assert.equal(economy.normalizeCommand('Alchemical Bench of Dry-Aging!'), 'alchemicalbenchofdryaging');
});

t('default communal stations exist', () => {
  assert.ok(economy.DEFAULT_STATIONS.find((s) => s.command === 'saucepan'));
  assert.ok(economy.DEFAULT_STATIONS.find((s) => s.command === 'deepfryer'));
});

t('payment: perfect dish pays at/above base; refusal pays zero', () => {
  const order = { archetype: { tip: 1, creativityBonus: 0.3, refuse: 0.45 }, payBase: 100 };
  const good = economy.payment(order, 95, 95, false);
  assert.ok(good.paid >= 100, `expected >=100 got ${good.paid}`);
  const bad = economy.payment(order, 10, 10, false);
  assert.equal(bad.paid, 0);
  assert.equal(bad.refused, true);
});

t('payment: Ramses multiplies the payout', () => {
  const order = { archetype: { tip: 1, creativityBonus: 0.3, refuse: 0.45 }, payBase: 100 };
  const normal = economy.payment(order, 90, 90, false).paid;
  const ramses = economy.payment(order, 90, 90, true).paid;
  assert.ok(ramses > normal, `ramses ${ramses} should exceed normal ${normal}`);
});

t('rent scales with players and round number', () => {
  const r1 = economy.rentFor(1, 1);
  const r5 = economy.rentFor(5, 1);
  const r1late = economy.rentFor(1, 6);
  assert.ok(r5 > r1);
  assert.ok(r1late > r1);
});

t('splitPayout (contribution) divides profit and hands remainder out', () => {
  const players = { a: { contributed: 300 }, b: { contributed: 100 }, c: { contributed: 0 } };
  const split = economy.splitPayout(100, players, 'contribution');
  assert.equal(split.c, undefined, 'non-contributors get nothing');
  assert.ok(split.a > split.b, 'bigger contributor gets more');
  assert.equal(split.a + split.b, 100, 'all profit handed out, no leak');
});

// ---- filter ---------------------------------------------------------------
const filter = await import('../src/kitchen/filter.js');
console.log('filter:');

t('clean strips even mild words', () => {
  const out = filter.enforce('what the hell is this damn mess', 'clean');
  assert.ok(!/hell|damn/i.test(out), out);
});

t('full keeps comedic profanity', () => {
  const out = filter.enforce('this bloody dish is great', 'full');
  assert.ok(/bloody/i.test(out));
});

t('HARD FLOOR redacts slurs even at full', () => {
  const out = filter.enforce('you absolute retard', 'full');
  assert.ok(!/retard/i.test(out), 'slur must be censored regardless of level');
});

// ---- customers / spawning -------------------------------------------------
const customers = await import('../src/kitchen/customers.js');
console.log('customers:');

const round = { orders: [], nextOrderId: 1, lastSpawnAt: 0 };
t('spawnInitialBatch creates the opening rush', () => {
  const batch = customers.spawnInitialBatch(round);
  assert.ok(batch.length >= 1);
  assert.ok(round.orders[0].want && round.orders[0].archetype && round.orders[0].request);
});

t('resolveTarget returns the oldest unclaimed order', () => {
  const player = { id: 'p1', claim: null };
  const target = customers.resolveTarget(round, player, null);
  assert.ok(target && target.status === 'waiting');
});

t('sweepExpired moves out-of-patience customers to left', () => {
  const r2 = { orders: [{ id: 1, status: 'waiting', spawnedAt: Date.now() - 99_999_999, patienceMs: 1000 }], nextOrderId: 2 };
  const left = customers.sweepExpired(r2);
  assert.equal(left.length, 1);
  assert.equal(r2.orders[0].status, 'left');
});

// ---- judge (mocked LLM) ---------------------------------------------------
console.log('judge:');

t('judge.parseVerdict-equivalent: offline scorer returns sane bounds', async () => {
  // Force offline path by exhausting the budget.
  const budget = await import('../src/budget.js');
  // Spend the whole budget so hasBudget() is false -> offline scorer.
  budget.record(10 ** 9);
  const judge = await import('../src/kitchen/judge.js');
  const order = customers.spawnOrder({ orders: [], nextOrderId: 1 });
  const station = economy.DEFAULT_STATIONS.find((s) => s.command === 'deepfryer');
  const v = await judge.judgeCook({ order, station, ingredients: 'chicken, batter, paprika', ramsesActive: false, language: 'full' });
  assert.ok(v.quality >= 0 && v.quality <= 100);
  assert.ok(v.fit >= 0 && v.fit <= 100);
  assert.ok(typeof v.reaction === 'string' && v.reaction.length > 0);
  assert.ok(v.source.startsWith('offline'));
});

console.log(`\nAll ${pass.length} checks passed.`);
