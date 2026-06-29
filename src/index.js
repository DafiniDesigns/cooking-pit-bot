import {
  Client,
  GatewayIntentBits,
  Partials,
  Events,
} from 'discord.js';
import { config } from './config.js';
import { commandMap } from './commands/index.js';
import { initKitchen, handleKitchenMessage } from './kitchen/index.js';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // privileged — enable in the Dev Portal
  ],
  partials: [Partials.Channel],
});

client.once(Events.ClientReady, async (c) => {
  console.log(`The Cooking Pit online as ${c.user.tag}. Serving ${c.guilds.cache.size} server(s).`);
  await initKitchen(c);
});

// --- Deterministic half: /kitchen admin slash commands ----------------------
client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const command = commandMap.get(interaction.commandName);
  if (!command) return;
  try {
    await command.execute(interaction);
  } catch (err) {
    console.error(`[command:${interaction.commandName}]`, err);
    const reply = { content: 'Command failed. The error has been logged.', ephemeral: true };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(reply).catch(() => {});
    } else {
      await interaction.reply(reply).catch(() => {});
    }
  }
});

// --- Play half: `!` message commands routed into the game -------------------
client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot) return;
  await handleKitchenMessage(message);
});

client.login(config.discordToken);
