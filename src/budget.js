import { config } from './config.js';

// Tracks output tokens spent today. Resets when the calendar day changes.
let spentToday = 0;
let day = new Date().getDate();

function rolloverIfNeeded() {
  const today = new Date().getDate();
  if (today !== day) {
    day = today;
    spentToday = 0;
  }
}

/** True if there's still daily token budget left for an LLM judging call. */
export function hasBudget() {
  rolloverIfNeeded();
  return spentToday < config.kitchen.dailyTokenBudget;
}

/** Record token spend after an API call. */
export function record(outputTokens) {
  rolloverIfNeeded();
  spentToday += outputTokens || 0;
}

export function status() {
  rolloverIfNeeded();
  return { spentToday, budget: config.kitchen.dailyTokenBudget };
}
