// Where the live copy of the game runs. This is the file a fork edits (with `routes` in wrangler.jsonc) to put the
// game on its own address. Only the live copy reports its visits and finished games to the public totals, and the
// invite pictures and the sign-in address are worked out from it; a copy running anywhere else does none of that.

/** The host name the live game is served from. */
export const LIVE_HOST = 'bingo.codeoni.com';

/** The same as an origin, with the scheme. */
export const LIVE_ADDRESS = 'https://' + LIVE_HOST;

/** Where the live copy adds to the public totals, one for a visit and one for a finished game. */
export const COUNTS_ADDRESS = 'https://codeoni.com/api/counts';

/** The CodeOni home page, where every screen of the game links back to. */
export const CODEONI_ADDRESS = 'https://codeoni.com';

/** The CodeOni playground, where the rest of the games and tools are. */
export const PLAYGROUND_ADDRESS = 'https://codeoni.com/playground';

/** This game's own page on the CodeOni site. */
export const PROJECT_ADDRESS = 'https://codeoni.com/projects/bingo';

/** Where a player writes when something is wrong. */
export const CONTACT_ADDRESS = 'pasan@dev.codeoni.com';
