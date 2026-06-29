// Customer archetypes and dish themes — pure data, no logic.
//
// The MECHANICAL numbers here (payBase, patience, thresholds, tip) are what the
// deterministic economy runs on. The LLM never sees money; it only ever judges
// quality/fit, and the engine multiplies that judgement by these fixed numbers.
// So this table is the dial you turn to balance the game.
//
// `themes` are keyword tags used by the offline fallback scorer (when the LLM is
// unavailable or the daily token budget is spent) to roughly grade a dish by
// keyword overlap. The LLM judge gets the human-readable `want` text instead.

// --- Dish wants -------------------------------------------------------------
// What a customer might ask for. `want` is shown/told; `themes` feed the
// offline scorer; `stationHint` nudges which station fits best (flavour only —
// the LLM still decides, this is just for template colour).
export const DISHES = [
  { want: 'something fried, crispy and shamelessly greasy', themes: ['fried', 'crispy', 'greasy', 'hot', 'golden', 'oil'], stationHint: 'deepfryer' },
  { want: 'a rich, slow-simmered sauce over something', themes: ['sauce', 'simmer', 'rich', 'reduction', 'savoury', 'warm'], stationHint: 'saucepan' },
  { want: 'a smooth, cold blended drink', themes: ['smooth', 'blended', 'cold', 'drink', 'fruit', 'creamy'], stationHint: 'blender' },
  { want: 'a hearty comfort plate that tastes like home', themes: ['hearty', 'comfort', 'warm', 'filling', 'savoury', 'classic'], stationHint: 'saucepan' },
  { want: 'something fresh, light and a little fancy', themes: ['fresh', 'light', 'crisp', 'green', 'delicate', 'plated'], stationHint: 'saucepan' },
  { want: 'a sweet dessert with a bit of drama', themes: ['sweet', 'dessert', 'sugar', 'caramel', 'rich', 'indulgent'], stationHint: 'saucepan' },
  { want: 'a spicy dish that actually fights back', themes: ['spicy', 'hot', 'chilli', 'bold', 'fiery', 'pepper'], stationHint: 'saucepan' },
  { want: 'a thick, frothy shake', themes: ['thick', 'frothy', 'shake', 'cold', 'sweet', 'blended'], stationHint: 'blender' },
  { want: 'crunchy bar snacks to go with a drink', themes: ['crunchy', 'fried', 'salty', 'snack', 'crispy', 'hot'], stationHint: 'deepfryer' },
  { want: 'a savoury soup or broth', themes: ['soup', 'broth', 'warm', 'savoury', 'simmer', 'comfort'], stationHint: 'saucepan' },
];

// --- Archetypes -------------------------------------------------------------
// payBase: [min,max] coins this customer pays for a *perfect* dish (rolled once
//   at spawn so it's stable). Real payment = base * satisfaction * tip.
// patienceMin: minutes before they leave un-served (no pay).
// tip: multiplier applied to payment; >1 means generous, <1 stingy.
// creativityBonus: extra tip per point of "quality" above the fit line — these
//   customers reward flair.
// refuse: if satisfaction (0..1) falls below this, they pay NOTHING and storm off.
// tone: a tag handed to the LLM and to the template engine for voice.
export const ARCHETYPES = [
  {
    id: 'kind',
    descriptors: ['a warm regular', 'a smiling grandmother', 'a gentle first-timer', 'a soft-spoken local'],
    tone: 'kind, patient, forgiving, easily delighted',
    payBase: [40, 70], patienceMin: 14, tip: 1.15, creativityBonus: 0.25, refuse: 0.1, weight: 5,
    templates: [
      "Hi dear, whenever you're ready — {want}? No rush at all.",
      "Oh, {want} would be just lovely, thank you so much.",
      "Take your time! I'd love {want} if it's not too much trouble.",
    ],
  },
  {
    id: 'karen',
    descriptors: ['an upper-class woman with a designer handbag', 'a man tapping a platinum card', 'a regional manager of something', 'someone who wants the manager'],
    tone: 'demanding, entitled, impatient, very hard to please, generous only when impressed',
    payBase: [110, 180], patienceMin: 7, tip: 1.0, creativityBonus: 0.4, refuse: 0.45, weight: 3,
    templates: [
      "I'll have {want}. And it had BETTER be perfect.",
      "Listen — {want}. I don't tolerate mediocrity. Chop chop.",
      "Do you even know who I am? {want}. Flawless. Now.",
    ],
  },
  {
    id: 'drunk',
    descriptors: ['a swaying barfly', 'someone three drinks deep', 'a cheerful drunk', 'a wobbling stag party escapee'],
    tone: 'sloppy, chaotic, vague, easily pleased, affectionate',
    payBase: [50, 110], patienceMin: 18, tip: 1.1, creativityBonus: 0.15, refuse: 0.05, weight: 4,
    templates: [
      "ayyy chef... *hic*... gimme {want}, yeah? love you man.",
      "okayokayokay listen. {want}. that's the dream. that's the WHOLE dream.",
      "i want... *hic*... {want}. and a hug. mostly the hug.",
    ],
  },
  {
    id: 'critic',
    descriptors: ['a food critic with a notebook', 'a famous reviewer in dark glasses', 'someone photographing every plate', 'a blogger with 12 followers'],
    tone: 'discerning, articulate, demanding but fair, rewards genuine creativity above all',
    payBase: [90, 150], patienceMin: 10, tip: 1.05, creativityBonus: 0.6, refuse: 0.4, weight: 2,
    templates: [
      "Surprise me. {want} — but make it say something.",
      "I've eaten everywhere. Show me {want} I haven't seen before.",
      "{want}. And I'll be taking notes. Detailed ones.",
    ],
  },
  {
    id: 'kid',
    descriptors: ['a small child on a booster seat', 'a sticky-fingered six-year-old', 'a kid who has Opinions'],
    tone: 'fussy, blunt, honest, pleased by sweet or fun food',
    payBase: [25, 45], patienceMin: 9, tip: 1.0, creativityBonus: 0.2, refuse: 0.35, weight: 2,
    templates: [
      "I want {want}. But no green bits. EW.",
      "{want}!!! and it has to be FUN or I'm telling my mum.",
      "Can I have {want}? Pleeeease? I'll be good.",
    ],
  },
  {
    id: 'healthnut',
    descriptors: ['a gym-bro in a tank top', 'a yoga instructor', 'someone clutching a reusable bottle'],
    tone: 'earnest, particular about freshness and lightness, suspicious of grease',
    payBase: [60, 100], patienceMin: 11, tip: 1.1, creativityBonus: 0.35, refuse: 0.4, weight: 2,
    templates: [
      "I'll take {want} — keep it clean, yeah? Macros matter.",
      "{want}, but light. My body is a temple, chef.",
      "Fresh ingredients only please. {want}.",
    ],
  },
];

// First/second name fragments for quick procedural customer names (no LLM call).
export const NAME_PARTS = {
  first: ['Marg', 'Derek', 'Priya', 'Coral', 'Reg', 'Tina', 'Bjorn', 'Cleo', 'Hank', 'Mabel', 'Otto', 'Suze', 'Vince', 'Noor', 'Dot', 'Wally'],
  last: ['Pemberton', 'McAllister', 'Okonkwo', 'Vyne', 'Brittle', 'Saint-Croix', 'Bumble', 'Grange', 'Halloway', 'Pope', 'Quill', 'Strudel'],
};
