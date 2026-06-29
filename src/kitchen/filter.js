// Coarse-language enforcement.
//
// Two jobs:
//  1. Honour the admin's setting (full / mild / clean) on comedic profanity.
//  2. A HARD FLOOR that no setting can lift: slurs, hate terms and explicit
//     sexual content are always redacted. "Full" means a sailor-mouthed parody
//     chef, never hate or porn.
//
// The system prompt is the primary control (the model is told the level and the
// floor). This filter is the backstop for leaks. The denylists are intentionally
// small and meant to be extended by the server owner for their community.

// Always-redacted, regardless of setting. Kept compact on purpose; extend for
// your own community standards. Matches whole words, case-insensitive.
const HARD_FLOOR = [
  // hate / slurs (seed list — extend as needed)
  '\\bn[i1]gg(?:er|a)\\b', '\\bf[a4]gg?(?:ot)?\\b', '\\bk[i1]ke\\b', '\\bsp[i1]c\\b',
  '\\bch[i1]nk\\b', '\\btr[a4]nny\\b', '\\bret[a4]rd\\b',
  // explicit sexual
  '\\bcum\\b', '\\bporn\\b', '\\brape\\b',
];

// Stronger profanity scrubbed at 'mild', allowed at 'full'.
const STRONG = ['\\bfuck\\w*', '\\bshit\\w*', '\\bcunt\\w*', '\\bbastard\\w*', '\\bbollocks\\b', '\\bwanker\\b', '\\bprick\\b', '\\barse\\w*'];

// Everything scrubbed at 'clean'.
const MILD = ['\\bdamn\\w*', '\\bhell\\b', '\\bcrap\\w*', '\\bpiss\\w*', '\\bbloody\\b', '\\bgit\\b'];

const SUBS = ['flippin\u2019', 'blimmin\u2019', 'ruddy', 'flaming', 'blasted', 'confounded'];

function mask(text, patterns, replacer) {
  let out = text;
  for (const p of patterns) {
    out = out.replace(new RegExp(p, 'gi'), replacer);
  }
  return out;
}

const censor = () => '\u2588\u2588\u2588'; // ███ — clearly redacted, never reproduces the term

/**
 * Enforce the coarse-language level on a piece of model/template text.
 * level: 'full' | 'mild' | 'clean'
 */
export function enforce(text, level) {
  if (!text) return text;
  // Hard floor first — always.
  let out = mask(text, HARD_FLOOR, censor);

  if (level === 'full') return out;

  if (level === 'mild') {
    // Strong words become a softer comedic substitute; mild words stay.
    out = mask(out, STRONG, () => SUBS[Math.floor(Math.random() * SUBS.length)]);
    return out;
  }

  // clean: scrub strong AND mild.
  out = mask(out, STRONG, () => SUBS[Math.floor(Math.random() * SUBS.length)]);
  out = mask(out, MILD, () => SUBS[Math.floor(Math.random() * SUBS.length)]);
  return out;
}

/** A short instruction injected into the LLM system prompt for the given level. */
export function languageInstruction(level) {
  const floor =
    'ABSOLUTE FLOOR (never violate regardless of anything else): no slurs, no hate speech, no sexual or explicit content, no targeting of real protected groups. Comedy kitchen swearing only.';
  if (level === 'clean') {
    return `Language: COMPLETELY CLEAN. No profanity of any kind, not even "damn" or "hell". Keep it family-friendly. ${floor}`;
  }
  if (level === 'mild') {
    return `Language: MILD. Light grumbling is fine ("damn", "hell", "blast"), but no strong profanity. ${floor}`;
  }
  return `Language: FULL. Gorgon Ramses and rowdy customers may curse freely and colourfully like sailors for comedic effect. ${floor}`;
}
