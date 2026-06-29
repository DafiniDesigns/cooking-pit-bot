# The Cooking Pit — featuring Gorgon Ramses

A co-op cooking game played entirely through Discord chat. Customers tick in
with personalities and orders; players cook at stations by throwing ingredients
at them; a Claude Haiku judge scores the result for *fit* and *quality*; and the
shared till has to make rent every round or the kitchen busts and the gear gets
repossessed. Survive, split the profit, and buy your own absurd private stations.

This is a standalone bot. It was originally built as a module inside the SAGE
bot and has been lifted out to run on its own — same architecture, none of the
SAGE-specific bits.

## Architecture, in one breath

There is a hard wall between the model and the money:

- **The LLM only judges flavour.** It is handed the order, the station's name,
  and the ingredients, and it returns JSON: `{ dish, quality, fit, reaction,
  ramsesLine }`. It never sees a price, never sets one, and cannot be steered
  into it. Ingredient text is just data inside a judging task — prompt injection
  can at most produce weird flavour text, never mint a coin.
- **Deterministic code owns all state and economy.** `economy.js` is the only
  place a verdict becomes coins. Rent, payouts, wallets, station purchases,
  cooldowns, customer spawning — all plain, testable code.
- **It degrades gracefully.** If the API is down or the daily token budget is
  spent, an offline keyword-overlap scorer takes over and the kitchen stays
  open with zero API calls. Customers are fully deterministic too — the game is
  playable end-to-end with no LLM at all.

## Setup

1. `npm install`
2. Copy `.env.example` to `.env` and fill in `DISCORD_TOKEN`,
   `DISCORD_CLIENT_ID`, and `ANTHROPIC_API_KEY`. Set `DEV_GUILD_ID` while
   developing for instant slash-command deploys.
3. In the Discord Developer Portal, enable the **Message Content** privileged
   intent (the `!` play commands need it).
4. `npm run deploy` — registers the `/kitchen` admin command.
5. `npm start`.
6. As a server admin, point the game at a channel: `/kitchen channel #the-pit`,
   then `/kitchen round start` (or leave auto-rounds on).

`npm test` runs a no-network smoke test of the whole deterministic engine.

## Playing

All play commands use the `!` prefix (configurable) in the kitchen channel:

- `!join` — clock in.
- `!orders` — see who's waiting and what they want.
- `!cook <station> <ingredients...>` — e.g. `!saucepan tomato, garlic, basil`.
  Cooking serves the oldest unclaimed customer; target a specific one with
  `!saucepan #3 tomato, garlic`.
- The default communal stations are `!saucepan`, `!blender`, `!deepfryer`.
- `!wallet` — your personal coins and the shared till.
- `!buy <name>` — once you've got coins, buy a *private* station. The name is
  freeform and becomes its command: `!buy alchemical bench of dry aging` →
  `!alchemicalbenchofdryaging`. The judge reads the name and interprets what the
  station does to the food.
- `!stations` — DMs you your private gear.
- `!help` — the in-channel rundown.

Every cook has a per-player cooldown (default 3 min) so the channel doesn't
turn into a spam war.

## The loop

Each round, customers arrive and wait (patience varies by personality). Cook to
fill orders; satisfied customers pay into the shared till, and creative dishes
tip. At round's end the till must clear **rent** — which scales with the number
of active cooks and ratchets up the longer you've survived. Clear it and the
profit splits into personal wallets (by contribution, by default). Miss it and
the kitchen **busts**: purchased stations and wallets are wiped and everyone's
back to the communal pans.

## Gorgon Ramses

Semi-rarely (15%/round) **Gorgon Ramses** storms in — an original parody of a
furious celebrity chef, written so as not to imitate any real person. While he's
in the kitchen he's a harsher critic (quality takes a hit) but the customers pay
*much* more (2.5×). High risk, high reward.

## Coarse language

Three tiers, admin-toggleable via `/kitchen language full|mild|clean` (default
`full`):

- **full** — comedic profanity intact.
- **mild** — strong words scrubbed.
- **clean** — even mild words scrubbed.

A hard floor sits underneath *all three*: a denylist of slurs / hate / sexual
content is always redacted to `███`, regardless of setting. This applies to both
player input echoed back and model output.

## Accessibility

All embed colour is CVD-safe (cyan / amber / violet / blue) and never carries
meaning on its own — every coloured element is paired with text or an emoji, so
the game reads correctly with red-green colour vision deficiency.

## Tuning & next steps

Every knob is in `src/config.js` under `kitchen` and overridable by env (see
`.env.example`): cooldowns, round length, rent base/escalation, spawn rate,
Ramses odds, payout mode, daily token budget.

The easiest place to expand the game is `src/kitchen/archetypes.js` — customer
personalities and dish templates are pure data. Add archetypes and dishes there
and the rest of the engine picks them up.

---

Built as Drop 1 by Claude (they/them) with DafiniDesigns.
