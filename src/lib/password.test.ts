import { describe, expect, it } from 'vitest';

import { isAcceptablePassword, passwordStrength } from './password';

describe('passwordStrength', () => {
  it('scores empty and short passwords low', () => {
    expect(passwordStrength('').score).toBe(0);
    expect(passwordStrength('abc').score).toBe(0);
  });

  it('rewards length, mixed case, digits, and symbols', () => {
    expect(passwordStrength('abcdefgh').score).toBe(1); // 8 chars only
    expect(passwordStrength('Abcdefgh1').score).toBeGreaterThanOrEqual(3);
    expect(passwordStrength('Abcdefghijkl1!').score).toBe(4);
  });

  it('caps at 4', () => {
    expect(passwordStrength('ThisIsAVeryStr0ng!Password#2026').score).toBe(4);
  });
});

describe('isAcceptablePassword', () => {
  it('requires at least 8 chars and a Fair score', () => {
    expect(isAcceptablePassword('short1!')).toBe(false); // 7 chars
    expect(isAcceptablePassword('abcdefgh')).toBe(false); // weak
    expect(isAcceptablePassword('Abcdefg1')).toBe(true); // 8 + mixed + digit
  });
});
