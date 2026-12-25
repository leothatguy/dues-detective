import { normalise } from "../../convex/matching";

type Member = { _id: string; household: string; due: number };

/** Keep each whole family together even when a name or status filter hides
 * some of its members. Only add amounts verified for an individual. */
export function households<T extends Member>(members: T[], balances: ReadonlyMap<string, number>) {
  const groups = new Map<string, {
    key: string; name: string; members: T[];
    paid: number; collected: number; outstanding: number; reviewing: number;
  }>();
  for (const member of members) {
    const name = member.household.trim();
    if (!name) continue;
    const key = normalise(name) || name;
    let group = groups.get(key);
    if (!group) {
      group = { key, name, members: [], paid: 0, collected: 0, outstanding: 0, reviewing: 0 };
      groups.set(key, group);
    }
    group.members.push(member);
    const balance = balances.get(member._id);
    if (balance === undefined) {
      group.reviewing += member.due;
      continue;
    }
    if (balance === 0) group.paid++;
    group.collected += member.due - balance;
    group.outstanding += balance;
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}
