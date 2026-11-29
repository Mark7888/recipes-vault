import { describe, expect, it } from 'vitest';
import { PASSWORD_RULES, validatePassword } from './password';

describe('validatePassword', () => {
  it.each([
    ['', 'at least 8 characters'],
    ['Ab1', 'at least 8 characters'],
    ['abcdefg1', 'uppercase'],
    ['ABCDEFGH', 'number'],
  ])('rejects %j (%s)', (password, reason) => {
    expect(validatePassword(password)).toContain(reason);
  });

  it('reports the first rule that fails', () => {
    // Too short, no uppercase and no number: the length rule comes first.
    expect(validatePassword('abc')).toBe(PASSWORD_RULES[0].message);
  });

  it.each(['Abcdefg1', 'Password123'])('accepts %j', (password) => {
    expect(validatePassword(password)).toBeNull();
  });

  it('counts an accented capital as an uppercase letter', () => {
    // Regression: [A-Z] turned away "Árvíztűrő1" for lacking an uppercase letter.
    expect(validatePassword('árvíztűrŐ1')).toBeNull();
    expect(validatePassword('Árvíztűrő1')).toBeNull();
  });
});
