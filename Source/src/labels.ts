// How a player is written next to their name: a username for a signed-in player, "(guest)" for
// a guest, nothing for a seat that came without an account. Callers render this inside <bdi>,
// because names and usernames come from other people.
export function playerLabel(player: { name: string; account: { kind: 'guest' | 'full'; handle: string | null } | null }): string {
  const { name, account } = player;
  if (!account) return name;
  if (account.kind === 'guest') return name + ' (guest)';
  // A signed-in player can have no username yet; the name alone then.
  return account.handle ? name + ' @' + account.handle : name;
}
