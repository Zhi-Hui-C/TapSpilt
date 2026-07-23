import { describe, expect, it } from 'vitest';

import { findQuickGroup, knownPeople, quickGroupName } from './quick-group';

const ME = 'user-me';

const groups = [
  {
    id: 'g1',
    is_hidden: false,
    members: [
      { id: 'm1', display_name: 'Me', linked_user_id: ME },
      { id: 'm2', display_name: 'Ana', linked_user_id: 'user-ana' },
      { id: 'm3', display_name: 'Bob', linked_user_id: null },
    ],
  },
  {
    id: 'g2',
    is_hidden: true,
    members: [
      { id: 'm4', display_name: 'Me', linked_user_id: ME },
      { id: 'm5', display_name: 'Ana', linked_user_id: 'user-ana' },
    ],
  },
];

describe('knownPeople', () => {
  it('dedupes linked users by id and phantoms by name, excludes me', () => {
    const people = knownPeople(groups, ME);
    expect(people.map((p) => p.name)).toEqual(['Ana', 'Bob']);
    expect(people.find((p) => p.name === 'Ana')?.userId).toBe('user-ana');
    expect(people.find((p) => p.name === 'Bob')?.userId).toBeNull();
  });
});

describe('findQuickGroup', () => {
  it('finds an existing hidden pair group', () => {
    const ana = { key: 'user-ana', name: 'Ana', userId: 'user-ana' };
    expect(findQuickGroup(groups, ME, [ana])).toBe('g2');
  });

  it('never matches visible groups', () => {
    const ana = { key: 'user-ana', name: 'Ana', userId: 'user-ana' };
    const bob = { key: 'bob', name: 'Bob', userId: null };
    // g1 has exactly me+Ana+Bob but is visible — must not match
    expect(findQuickGroup(groups, ME, [ana, bob])).toBeNull();
  });

  it('matches phantoms case-insensitively', () => {
    const withPhantom = [
      {
        id: 'g3',
        is_hidden: true,
        members: [
          { id: 'a', display_name: 'Me', linked_user_id: ME },
          { id: 'b', display_name: 'Bob', linked_user_id: null },
        ],
      },
    ];
    expect(findQuickGroup(withPhantom, ME, [{ key: 'bob', name: 'bob', userId: null }])).toBe('g3');
  });

  it('requires exact member sets', () => {
    const ana = { key: 'user-ana', name: 'Ana', userId: 'user-ana' };
    const carl = { key: 'carl', name: 'Carl', userId: null };
    expect(findQuickGroup(groups, ME, [ana, carl])).toBeNull();
  });
});

describe('quickGroupName', () => {
  it('joins names', () => {
    expect(
      quickGroupName([
        { key: 'a', name: 'Ana', userId: null },
        { key: 'b', name: 'Bob', userId: null },
      ])
    ).toBe('Ana & Bob');
  });

  it('caps at 80 chars', () => {
    const long = Array.from({ length: 20 }, (_, i) => ({
      key: `k${i}`,
      name: `Person${i}`,
      userId: null,
    }));
    expect(quickGroupName(long).length).toBeLessThanOrEqual(80);
  });
});
