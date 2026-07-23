import { describe, expect, it } from 'vitest';

import { computeDashboard } from './dashboard';

const ME = 'user-me';
const FRIEND = 'user-friend';

describe('computeDashboard', () => {
  it('aggregates a linked friend across two groups', () => {
    const groups = [
      {
        id: 'g1',
        name: 'Trip',
        default_currency: 'USD',
        members: [
          { id: 'm1', display_name: 'Me', linked_user_id: ME },
          { id: 'm2', display_name: 'Ana', linked_user_id: FRIEND },
        ],
      },
      {
        id: 'g2',
        name: 'Rent',
        default_currency: 'USD',
        members: [
          { id: 'm3', display_name: 'Me', linked_user_id: ME },
          { id: 'm4', display_name: 'Ana', linked_user_id: FRIEND },
        ],
      },
    ];
    const balances = [
      { group_id: 'g1', member_id: 'm1', balance_cents: 500 }, // Ana owes me 5 in Trip
      { group_id: 'g1', member_id: 'm2', balance_cents: -500 },
      { group_id: 'g2', member_id: 'm3', balance_cents: -200 }, // I owe Ana 2 in Rent
      { group_id: 'g2', member_id: 'm4', balance_cents: 200 },
    ];

    const dash = computeDashboard(ME, groups, balances);
    expect(dash.rows).toHaveLength(1);
    expect(dash.rows[0].netCents).toBe(300); // merged: +500 - 200
    expect(dash.rows[0].groupNames).toEqual(['Trip', 'Rent']);
    expect(dash.owedToMeCents).toBe(300);
    expect(dash.iOweCents).toBe(0);
  });

  it('keeps phantom members separate per group', () => {
    const groups = [
      {
        id: 'g1',
        name: 'A',
        default_currency: 'USD',
        members: [
          { id: 'm1', display_name: 'Me', linked_user_id: ME },
          { id: 'p1', display_name: 'Bob', linked_user_id: null },
        ],
      },
      {
        id: 'g2',
        name: 'B',
        default_currency: 'USD',
        members: [
          { id: 'm2', display_name: 'Me', linked_user_id: ME },
          { id: 'p2', display_name: 'Bob', linked_user_id: null },
        ],
      },
    ];
    const balances = [
      { group_id: 'g1', member_id: 'm1', balance_cents: 100 },
      { group_id: 'g1', member_id: 'p1', balance_cents: -100 },
      { group_id: 'g2', member_id: 'm2', balance_cents: 100 },
      { group_id: 'g2', member_id: 'p2', balance_cents: -100 },
    ];

    const dash = computeDashboard(ME, groups, balances);
    expect(dash.rows).toHaveLength(2); // two distinct Bobs
    expect(dash.owedToMeCents).toBe(200);
  });

  it('skips settled people and groups I am not in', () => {
    const groups = [
      {
        id: 'g1',
        name: 'A',
        default_currency: 'USD',
        members: [
          { id: 'm1', display_name: 'X', linked_user_id: 'someone-else' },
          { id: 'm2', display_name: 'Y', linked_user_id: null },
        ],
      },
    ];
    const balances = [
      { group_id: 'g1', member_id: 'm1', balance_cents: 100 },
      { group_id: 'g1', member_id: 'm2', balance_cents: -100 },
    ];
    const dash = computeDashboard(ME, groups, balances);
    expect(dash.rows).toHaveLength(0);
    expect(dash.owedToMeCents).toBe(0);
    expect(dash.iOweCents).toBe(0);
  });
});
