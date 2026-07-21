/** Small, offline lexicons that power the heuristic text analysis (no ML, no network). */

export const FILLER_WORDS = new Set([
  'um',
  'uh',
  'uhh',
  'umm',
  'er',
  'erm',
  'hmm',
  'like', // context-dependent; handled with a guard
  'basically',
  'literally',
  'actually',
  'honestly',
  'right',
  'okay',
  'ok',
  'so',
  'yeah',
]);

/** Fillers only counted when they are discourse markers, not literal content. */
export const SOFT_FILLERS = new Set(['like', 'so', 'right', 'okay', 'ok', 'actually', 'basically']);

export const CTA_PHRASES = [
  'follow for more',
  'follow me',
  'subscribe',
  'like and follow',
  'comment below',
  'link in bio',
  'check the link',
  'dm me',
  'save this',
  'share this',
  'hit follow',
];

export const HOOK_STARTERS = [
  'the biggest',
  'the number one',
  'nobody talks about',
  'most people',
  'here is why',
  'stop doing',
  'this is the',
  'the secret',
  'i used to',
  'what if',
  'the truth about',
];

/** Words that signal a strong, specific statement. */
export const STRONG_WORDS = new Set([
  'never',
  'always',
  'exactly',
  'proven',
  'guaranteed',
  'secret',
  'biggest',
  'number',
  'best',
  'worst',
  'fastest',
  'free',
  'now',
  'today',
  'must',
]);

/** Tiny sentiment lexicon (-1..+1 contribution per hit). */
export const POSITIVE_WORDS = new Set([
  'great',
  'amazing',
  'love',
  'best',
  'win',
  'growth',
  'success',
  'easy',
  'powerful',
  'incredible',
  'breakthrough',
  'proven',
]);

export const NEGATIVE_WORDS = new Set([
  'hate',
  'worst',
  'fail',
  'failure',
  'hard',
  'struggle',
  'problem',
  'mistake',
  'quit',
  'lose',
  'bad',
  'never',
]);
