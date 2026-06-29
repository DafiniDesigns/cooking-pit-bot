import { ping } from './ping.js';
import { kitchen } from './kitchen.js';

// Single source of truth for both the runtime (index.js) and the deploy script.
export const commands = [ping, kitchen];

// Map for fast lookup at interaction time.
export const commandMap = new Map(commands.map((c) => [c.data.name, c]));
