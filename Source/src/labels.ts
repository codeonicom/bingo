// How a player is written next to their name: a username for a signed-in player, "(guest)" for
// a guest, nothing for a seat that came without an account. Callers render this inside <bdi>,
// because names and usernames come from other people.
export function playerLabel(player: {
  name: string;
  account: { kind: 'guest' | 'full'; handle: string | null } | null;
}): string {
  const { name, account } = player;
  if (!account) return name;
  if (account.kind === 'guest') return name + ' (guest)';
  // A signed-in player can have no username yet; the name alone then.
  return account.handle ? name + ' @' + account.handle : name;
}

/** A time left on a clock: 1:32 from a minute up, 27s below it. */
export function clockText(seconds: number): string {
  if (seconds < 60) return seconds + 's';
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

/** How long a turn lasts, as the settings line says it. 0 is no limit. */
export function turnLength(seconds: number): string {
  return seconds === 0
    ? 'no time limit'
    : seconds === 60
      ? '1 minute a turn'
      : seconds + ' seconds a turn';
}
