import { REST, Routes } from 'discord.js';
import { config } from './config.js';
import { commands } from './commands/index.js';

// Run with `npm run deploy`. If DEV_GUILD_ID is set, deploys to that guild
// (instant). Otherwise deploys globally (can take up to an hour to appear).
const body = commands.map((c) => c.data.toJSON());
const rest = new REST().setToken(config.discordToken);

try {
  if (config.devGuildId) {
    await rest.put(
      Routes.applicationGuildCommands(config.clientId, config.devGuildId),
      { body },
    );
    console.log(`Deployed ${body.length} command(s) to dev guild ${config.devGuildId}.`);
  } else {
    await rest.put(Routes.applicationCommands(config.clientId), { body });
    console.log(`Deployed ${body.length} command(s) globally.`);
  }
} catch (err) {
  console.error('Command deploy failed:', err);
  process.exit(1);
}
