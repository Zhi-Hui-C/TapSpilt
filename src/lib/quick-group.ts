/**
 * Quick expenses: pick people, and the expense lands in an auto-managed
 * hidden group (found or created). These helpers decide who "counts as the
 * same person" and whether an existing hidden group matches a selection.
 */

export type Person = {
  /** stable identity: user id for linked people, lowercase name for phantoms */
  key: string;
  name: string;
  userId: string | null;
};

export type MemberLike = { id: string; display_name: string; linked_user_id: string | null };
type GroupLike = { id: string; is_hidden: boolean; members: MemberLike[] };

/** Everyone I've ever shared a group with, deduplicated. */
export function knownPeople(groups: GroupLike[], myUserId: string): Person[] {
  const byKey = new Map<string, Person>();
  for (const group of groups) {
    if (!group.members.some((m) => m.linked_user_id === myUserId)) continue;
    for (const m of group.members) {
      if (m.linked_user_id === myUserId) continue;
      const key = m.linked_user_id ?? m.display_name.trim().toLowerCase();
      if (!byKey.has(key)) {
        byKey.set(key, { key, name: m.display_name, userId: m.linked_user_id });
      }
    }
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Find an existing hidden group whose seats are exactly me + the selected
 * people (linked people match by user id; phantoms by case-insensitive name).
 */
export function findQuickGroup(
  groups: GroupLike[],
  myUserId: string,
  people: Person[]
): string | null {
  for (const group of groups) {
    if (!group.is_hidden) continue;
    if (group.members.length !== people.length + 1) continue;
    if (!group.members.some((m) => m.linked_user_id === myUserId)) continue;

    const others = group.members.filter((m) => m.linked_user_id !== myUserId);
    const matchesAll = people.every((p) =>
      others.some((m) =>
        p.userId
          ? m.linked_user_id === p.userId
          : m.linked_user_id === null &&
            m.display_name.trim().toLowerCase() === p.name.trim().toLowerCase()
      )
    );
    if (matchesAll) return group.id;
  }
  return null;
}

/** "Ana & Bob" style name for an auto-created hidden group, capped at 80. */
export function quickGroupName(people: Person[]): string {
  const name = people.map((p) => p.name).join(' & ');
  return name.length <= 80 ? name : `${name.slice(0, 77)}...`;
}

/**
 * Once a quick group is materialized, map a picked Person back to their seat:
 * linked people by user id, phantoms by case-insensitive name.
 */
export function findMemberId(members: MemberLike[], person: Person): string | undefined {
  const match = members.find((m) =>
    person.userId
      ? m.linked_user_id === person.userId
      : m.linked_user_id === null &&
        m.display_name.trim().toLowerCase() === person.name.trim().toLowerCase()
  );
  return match?.id;
}
